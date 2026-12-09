// 녹화한 휴대폰 화면, 장면 제목과 문장 자막, 내레이션 음성을 1920×1080 영상 하나로 합친다.
//
//   node compose.mjs   → out/demo.mp4
//   DEMO_MODE=talk node compose.mjs   → out/talk/demo.mp4 (발표용 무음판)
//
// 읽는 것: out/raw.mp4, out/timeline.json, out/audio/<문장 id>.mp3(있는 것만), scenes.mjs의 caption
// 화면: 바탕색 위 왼쪽에 모서리가 둥근 휴대폰 화면, 오른쪽에 장면 번호와 제목, 그 아래 화자 설정 카드.
//       마지막 장면 뒤에는 scenes.mjs의 OUTRO(캐치프레이즈 화면)를 OUTRO.ms만큼 붙인다.
//       지금 말하는 문장은 영화 자막처럼 화면 아래 가운데에 어두운 띠 위 흰 글자로 띄운다.
// 색은 발표 디자인 시스템(docs/design-system.md)을 따른다.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);

const COLOR = { ground: "0xF4F2EC", ink: "0x1A1915", pencil: "0x4F4B42", yellow: "0xFED65C" };
// 아래 자막 자리를 비우려고 휴대폰 높이를 860으로 줄였다(가로는 녹화 비율 780:1688에 맞춤).
const PHONE = { w: 397, h: 860, x: 330, y: 34, r: 32 };
const BEZEL = { pad: 12, r: 44 };
const TEXT_X = 860;

// 첫 장면 시작을 0으로 옮긴다(녹화 앞의 빈 화면을 잘라 낸다). 장면과 문장 시각을 함께 옮긴다.
export function shiftTimeline({ scenes, lines }) {
  const base = scenes[0]?.startMs ?? 0;
  const move = (x) => ({ ...x, startMs: x.startMs - base, endMs: x.endMs - base });
  return { scenes: scenes.map(move), lines: lines.map(move) };
}

// 문장이 끝난 뒤 자막을 남겨 두는 시간. 다음 문장이 이 안에 오면 자막이 끊기지 않고 바로 바뀐다.
const SUB_HOLD_MS = 1500;

// 오른쪽 글자 영역이 언제 어떤 그림으로 바뀌는지. key는 "scene:<장면>"(제목만) 또는 "line:<문장>"(제목+문장).
export function panelStates({ scenes, lines }) {
  const states = [];
  const push = (key, startMs) => {
    if (states.at(-1)?.key !== key) states.push({ key, startMs });
  };
  for (const sc of scenes) {
    const own = lines.filter((l) => l.scene === sc.id);
    if (!own.length || own[0].startMs > sc.startMs) push(`scene:${sc.id}`, sc.startMs);
    own.forEach((l, k) => {
      push(`line:${l.id}`, l.startMs);
      const clearAt = l.endMs + SUB_HOLD_MS;
      const next = own[k + 1];
      if ((!next || next.startMs > clearAt) && clearAt < sc.endMs) push(`scene:${sc.id}`, clearAt);
    });
  }
  return states;
}

// 글자 영역 그림 목록(frames: { file, t })을 30fps 프레임 수로 나눈다. 경계는 누적 시각을 반올림해
// 정하므로 길이가 밀리지 않고, 한 프레임도 못 받는 짧은 그림은 뺀다.
export function panelSegments(frames, endT, fps = 30) {
  const segs = [];
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].t : endT;
    const n = Math.round(next * fps) - Math.round(f.t * fps);
    if (n > 0) segs.push({ file: f.file, frames: n });
  });
  return segs;
}

// 장면 사이 전환 카드(cards: { file, t, ms })를 글자 영역 목록에 끼운다. 카드가 떠 있는 동안 시작하려던
// 글자 영역은 카드가 끝난 뒤로 미루고, 그중 마지막 것만 남긴다.
export function withInterludes(frames, cards) {
  let out = [...frames];
  for (const c of cards) {
    const end = c.t + c.ms / 1000;
    const active = out.filter((f) => f.t <= end).at(-1);
    out = out.filter((f) => f.t < c.t || f.t > end);
    out.push({ file: c.file, t: c.t });
    if (active && !out.some((f) => f.t === end)) out.push({ file: active.file, t: end });
  }
  return out.sort((a, b) => a.t - b.t);
}

// 음성 입력(entries: { index: ffmpeg 입력 번호, startMs })을 문장 시작 시각만큼 늦춰 하나로 섞는다.
export function audioFilter(entries) {
  if (!entries.length) return "";
  const delayed = entries.map((e, k) => `[${e.index}:a]adelay=${e.startMs}|${e.startMs}[a${k}]`);
  const inputs = entries.map((_, k) => `[a${k}]`).join("");
  return `${delayed.join(";")};${inputs}amix=inputs=${entries.length}:normalize=0:dropout_transition=0[aout]`;
}

const sec = (ms) => (ms / 1000).toFixed(3);

// 오른쪽 글자 영역 그림(1920×1080, 투명 바탕)을 브라우저로 그린다. 글꼴은 앱과 같은 Pretendard.
// 장면마다 제목만 있는 그림 하나와, 문장마다 제목 아래 그 문장을 넣은 그림을 하나씩 만든다.
// 제목 위치는 문장이 있든 없든 같아서, 문장이 바뀌어도 제목은 움직이지 않는다.
async function renderPanels(scenes, speaker, dir) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const files = {};
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const hex = (c) => `#${c.slice(2)}`;
  const draw = async (i, s, line, file) => {
    await page.setContent(`<!doctype html><html><head><style>
      html,body{margin:0;background:transparent;font-family:"Pretendard","Pretendard Variable","Apple SD Gothic Neo",sans-serif;}
      .box{position:absolute;left:${TEXT_X}px;top:0;width:${1920 - TEXT_X - 120}px;height:1080px;}
      .brand{position:absolute;top:64px;font-size:30px;font-weight:600;color:${hex(COLOR.pencil)};letter-spacing:-0.3px}
      .main{position:absolute;top:150px;left:0;right:0}
      .bar{width:80px;height:9px;background:${hex(COLOR.yellow)};border-radius:5px}
      .num{margin-top:22px;font-size:30px;font-weight:600;color:${hex(COLOR.pencil)};font-variant-numeric:tabular-nums}
      .cap{margin-top:10px;font-size:64px;line-height:1.2;font-weight:800;color:${hex(COLOR.ink)};letter-spacing:-1.3px;word-break:keep-all}
      .who{position:absolute;top:500px;left:0;width:760px;background:#FFFFFF;border-radius:20px;padding:30px 36px;box-sizing:border-box;
        box-shadow:0 2px 0 rgba(26,25,21,.06)}
      .who-label{font-size:24px;font-weight:700;color:${hex(COLOR.pencil)};letter-spacing:.5px}
      .row{display:flex;gap:22px;margin-top:20px;align-items:baseline}
      .tag{flex:none;font-size:26px;font-weight:800;color:${hex(COLOR.ink)};background:${hex(COLOR.yellow)};border-radius:8px;padding:4px 12px}
      .row.parent .tag{background:#ECE8DD}
      .desc{font-size:30px;line-height:1.45;font-weight:600;color:${hex(COLOR.ink)};word-break:keep-all}
      .sub{position:absolute;left:0;right:0;bottom:30px;text-align:center}
      .sub span{display:inline-block;max-width:1560px;padding:12px 30px;background:rgba(14,13,11,.82);border-radius:10px;
        color:#FFFFFF;font-size:44px;line-height:1.4;font-weight:600;letter-spacing:-0.4px;word-break:keep-all;
        text-shadow:0 2px 3px rgba(0,0,0,.6)}
    </style></head><body><div class="box">
      <div class="brand">돌봄수첩</div>
      <div class="main"><div class="bar"></div>
        <div class="num">${String(i + 1).padStart(2, "0")} / ${String(scenes.length).padStart(2, "0")}</div>
        <div class="cap">${esc(s.caption)}</div>
      </div>
      <div class="who">
        <div class="who-label">말하는 사람</div>
        <div class="row"><span class="tag">나</span><span class="desc">${esc(speaker.me)}</span></div>
        <div class="row parent"><span class="tag">어머니</span><span class="desc">${speaker.parent.map(esc).join(" · ")}</span></div>
      </div>
    </div>
    ${line ? `<div class="sub"><span>${esc(line)}</span></div>` : ""}
    </body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: file, omitBackground: true });
  };
  for (const [i, s] of scenes.entries()) {
    files[`scene:${s.id}`] = join(dir, `panel-${s.id}.png`);
    await draw(i, s, null, files[`scene:${s.id}`]);
    for (const [k, line] of s.lines.entries()) {
      const id = `${s.id}-${k}`;
      files[`line:${id}`] = join(dir, `panel-${id}.png`);
      await draw(i, s, line, files[`line:${id}`]);
    }
  }
  await browser.close();
  return files;
}

// 마무리 화면(1920×1080, 바탕색으로 꽉 참). 노란 막대, 캐치프레이즈, 한 줄 설명, 주소.
async function renderOutro(outro, file, { brand = "돌봄수첩" } = {}) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const hex = (c) => `#${c.slice(2)}`;
  await page.setContent(`<!doctype html><html><head><style>
    html,body{margin:0;width:1920px;height:1080px;background:${hex(COLOR.ground)};font-family:"Pretendard","Pretendard Variable","Apple SD Gothic Neo",sans-serif;}
    .wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
    .brand{font-size:34px;font-weight:700;color:${hex(COLOR.pencil)};letter-spacing:-0.3px}
    .bar{width:96px;height:10px;background:${hex(COLOR.yellow)};border-radius:5px;margin:28px 0 40px}
    .phrase{font-size:84px;line-height:1.25;font-weight:800;color:${hex(COLOR.ink)};letter-spacing:-2px;word-break:keep-all;max-width:1500px}
    .sub{margin-top:36px;font-size:38px;line-height:1.45;font-weight:600;color:${hex(COLOR.pencil)};word-break:keep-all;max-width:1300px}
    .url{margin-top:56px;font-size:30px;font-weight:700;color:${hex(COLOR.ink)};background:#FFFFFF;border-radius:999px;padding:12px 30px}
  </style></head><body><div class="wrap">
    <div class="brand">${esc(brand)}</div><div class="bar"></div>
    <div class="phrase">${esc(outro.phrase)}</div>
    <div class="sub">${esc(outro.sub)}</div>
    ${outro.url ? `<div class="url">${esc(outro.url)}</div>` : ""}
  </div></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file });
  await browser.close();
}

// 모서리가 둥근 사각형 그림(흰 알파 마스크 또는 먹색 테두리)을 한 장 만든다.
async function roundedPng(file, w, h, r, rgba) {
  const inside = `lte(hypot(max(abs(X-W/2+0.5)-(W/2-${r})\\,0)\\,max(abs(Y-H/2+0.5)-(H/2-${r})\\,0))\\,${r})`;
  const geq = rgba ? `geq=r=26:g=25:b=21:a='255*${inside}'` : `geq=lum='255*${inside}'`;
  const fmt = rgba ? "rgba" : "gray";
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=black:s=${w}x${h}:d=1`, "-vf", `format=${fmt},${geq}`, "-frames:v", "1", "-update", "1", file]);
}

// 영상의 [startMs, endMs] 구간에서 가장 큰 소리(dB). 무음이면 -91 근처가 나온다.
async function peakDb(file, startMs, endMs) {
  const { stderr } = await run("ffmpeg", ["-nostats", "-ss", sec(startMs), "-t", sec(Math.max(200, endMs - startMs)), "-i", file, "-vn", "-af", "volumedetect", "-f", "null", "-"]);
  const m = stderr.match(/max_volume: (-?[\d.]+) dB/);
  return m ? Number(m[1]) : -Infinity;
}

async function exists(p) {
  return access(p).then(
    () => true,
    () => false
  );
}

async function main() {
  const here = fileURLToPath(new URL(".", import.meta.url));
  // DEMO_MODE=talk이면 발표용 무음판(out/talk/)을 합친다. 그 폴더에는 음성 파일이 없어 소리 없이 만든다.
  const out = process.env.DEMO_MODE === "talk" ? join(here, "out", "talk") : join(here, "out");
  const { SCENES, SPEAKER, OUTRO } = await import("./scenes.mjs");
  const raw = JSON.parse(await readFile(join(out, "timeline.json"), "utf-8"));
  if (!raw.scenes) throw new Error("out/timeline.json이 예전 형식이에요. node record.mjs로 다시 녹화해 주세요.");
  const offsetMs = raw.scenes[0].startMs;
  const timeline = shiftTimeline(raw);
  const sceneMs = timeline.scenes.at(-1).endMs;
  const outroMs = OUTRO?.ms ?? 0;
  const totalMs = sceneMs + outroMs;

  const work = join(out, "compose");
  await mkdir(work, { recursive: true });
  const mask = join(work, "mask.png");
  const bezel = join(work, "bezel.png");
  await roundedPng(mask, PHONE.w, PHONE.h, PHONE.r, false);
  await roundedPng(bezel, PHONE.w + BEZEL.pad * 2, PHONE.h + BEZEL.pad * 2, BEZEL.r, true);

  // 글자 영역은 그림을 시각대로 이어 붙인 영상 하나로 만들어 한 번만 얹는다.
  const panels = await renderPanels(SCENES, SPEAKER, work);
  const states = panelStates(timeline);
  let panelFrames = states.map((st) => ({ file: panels[st.key], t: st.startMs / 1000 }));
  // 전환 카드(scenes.mjs의 interlude)는 바탕까지 꽉 찬 그림이라, 떠 있는 동안 휴대폰 화면을 덮는다.
  const cards = [];
  for (const [i, s] of SCENES.entries()) {
    if (!s.interlude) continue;
    const file = join(work, `interlude-${s.id}.png`);
    await renderOutro(s.interlude, file, { brand: `${String(i + 1).padStart(2, "0")} / ${String(SCENES.length).padStart(2, "0")}` });
    const sc = timeline.scenes.find((x) => x.id === s.id);
    cards.push({ file, t: sc.startMs / 1000, ms: s.interlude.ms });
  }
  panelFrames = withInterludes(panelFrames, cards);
  // 마무리 화면은 글자 영역 목록 끝에 붙인다. 바탕까지 꽉 찬 그림이라 휴대폰 화면을 덮는다.
  if (outroMs) {
    const outro = join(work, "outro.png");
    await renderOutro(OUTRO, outro);
    panelFrames.push({ file: outro, t: sceneMs / 1000 });
  }
  // 글자 영역은 먼저 투명도가 있는 30fps 영상 한 편으로 굳힌다. 그림 목록을 concat 목록(ffconcat)으로
  // 넣었더니 짧은 그림 뒤의 그림이 통째로 빠지거나(2026-12-08, 1분 무렵부터 글자 영역이 사라짐, 전환 카드가
  // 안 보임) 했다. 그림마다 프레임 수를 정해 한 장씩 이어 붙인다.
  const panelTrack = join(work, "panels.mov");
  const segs = panelSegments(panelFrames, totalMs / 1000);
  const segArgs = ["-v", "error", "-y"];
  for (const g of segs) segArgs.push("-loop", "1", "-framerate", "30", "-i", g.file);
  const parts = segs.map((g, k) => `[${k}:v]format=rgba,trim=end_frame=${g.frames},setpts=PTS-STARTPTS[s${k}]`);
  const segScript = join(work, "panels-filter.txt");
  await writeFile(segScript, `${parts.join(";")};${segs.map((_, k) => `[s${k}]`).join("")}concat=n=${segs.length}:v=1:a=0[v]`, "utf-8");
  segArgs.push("-filter_complex_script", segScript, "-map", "[v]", "-c:v", "qtrle", panelTrack);
  await run("ffmpeg", segArgs);
  const args = ["-v", "error", "-y", "-ss", sec(offsetMs), "-t", sec(sceneMs), "-i", join(out, "raw.mp4"), "-loop", "1", "-i", mask, "-loop", "1", "-i", bezel];
  args.push("-i", panelTrack);
  const T = sec(totalMs);

  // 음성은 따로 한 파일로 먼저 섞는다. 화면 그래프와 한 번에 섞으면 입력이 27개를 넘는 구간부터
  // (2026-12-08 녹화에서 2분 무렵부터) 뒤쪽 문장이 소리 없이 빠졌다. 섞은 파일은 한 입력으로 얹는다.
  const audio = [];
  const voiceArgs = ["-v", "error", "-y"];
  for (const l of timeline.lines) {
    const file = join(out, "audio", `${l.id}.mp3`);
    if (await exists(file)) {
      audio.push({ index: audio.length, startMs: l.startMs, endMs: l.endMs });
      voiceArgs.push("-i", file);
    }
  }
  const voice = join(work, "voice.wav");
  if (audio.length) {
    const voiceScript = join(work, "voice-filter.txt");
    await writeFile(voiceScript, audioFilter(audio), "utf-8");
    voiceArgs.push("-filter_complex_script", voiceScript, "-map", "[aout]", "-ar", "44100", "-ac", "2", voice);
    await run("ffmpeg", voiceArgs, { maxBuffer: 1 << 24 });
    args.push("-i", voice);
  } else args.push("-f", "lavfi", "-t", T, "-i", "anullsrc=r=44100:cl=stereo");
  const video = [
    `color=c=${COLOR.ground}:s=1920x1080:r=30:d=${T}[bg]`,
    `[1:v]format=gray,scale=${PHONE.w}:${PHONE.h}[m]`,
    `[0:v]scale=${PHONE.w}:${PHONE.h}:flags=lanczos,format=rgba[p0]`,
    `[p0][m]alphamerge[p]`,
    `[bg][2:v]overlay=${PHONE.x - BEZEL.pad}:${PHONE.y - BEZEL.pad}:shortest=1[b1]`,
    `[b1][p]overlay=${PHONE.x}:${PHONE.y}:eof_action=repeat[b2]`,
    `[3:v]format=rgba[txt]`,
    `[b2][txt]overlay=0:0:eof_action=repeat[vout]`,
  ].join(";");
  const script = join(work, "filter.txt");
  // 음성은 끝까지 무음으로 늘려 마무리 화면에서도 소리 트랙이 끊기지 않게 한다.
  await writeFile(script, `${video};[4:a]apad[aout]`, "utf-8");
  args.push("-filter_complex_script", script, "-map", "[vout]", "-map", "[aout]");
  args.push("-t", T, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", join(out, "demo.mp4"));
  await run("ffmpeg", args, { maxBuffer: 1 << 24 });
  // 마지막 문장이 실제로 들리는지 확인한다. 소리가 빠졌으면 영상을 쓸 수 없으니 멈춘다.
  if (audio.length) {
    const last = audio.at(-1);
    const peak = await peakDb(join(out, "demo.mp4"), last.startMs, last.endMs);
    if (peak < -50) throw new Error(`마지막 문장(${sec(last.startMs)}초)이 들리지 않아요(최대 ${peak} dB). 음성 합성을 확인해 주세요.`);
  }
  console.log(`영상 ${(totalMs / 1000).toFixed(1)}초(마무리 ${(outroMs / 1000).toFixed(1)}초 포함), 음성 ${audio.length}개, 자막 전환 ${states.length}번 → ${join(out, "demo.mp4")}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.stderr || e.message);
    process.exit(1);
  });
}
