// 녹화한 휴대폰 화면, 장면 제목과 문장 자막, 내레이션 음성을 1920×1080 영상 하나로 합친다.
//
//   node compose.mjs   → out/demo.mp4
//
// 읽는 것: out/raw.mp4, out/timeline.json, out/audio/<문장 id>.mp3(있는 것만), scenes.mjs의 caption
// 화면: 바탕색 위 왼쪽에 모서리가 둥근 휴대폰 화면, 오른쪽에 장면 번호와 제목, 그 아래 화자 설정 카드.
//       지금 말하는 문장은 영화 자막처럼 화면 아래 가운데에 어두운 띠 위 흰 글자로 띄운다.
// 색은 발표 디자인 시스템(docs/design-system.md)을 따른다.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { concatList } from "./record.mjs";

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

// 모서리가 둥근 사각형 그림(흰 알파 마스크 또는 먹색 테두리)을 한 장 만든다.
async function roundedPng(file, w, h, r, rgba) {
  const inside = `lte(hypot(max(abs(X-W/2+0.5)-(W/2-${r})\\,0)\\,max(abs(Y-H/2+0.5)-(H/2-${r})\\,0))\\,${r})`;
  const geq = rgba ? `geq=r=26:g=25:b=21:a='255*${inside}'` : `geq=lum='255*${inside}'`;
  const fmt = rgba ? "rgba" : "gray";
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=black:s=${w}x${h}:d=1`, "-vf", `format=${fmt},${geq}`, "-frames:v", "1", "-update", "1", file]);
}

async function exists(p) {
  return access(p).then(
    () => true,
    () => false
  );
}

async function main() {
  const here = fileURLToPath(new URL(".", import.meta.url));
  const out = join(here, "out");
  const { SCENES, SPEAKER } = await import("./scenes.mjs");
  const raw = JSON.parse(await readFile(join(out, "timeline.json"), "utf-8"));
  if (!raw.scenes) throw new Error("out/timeline.json이 예전 형식이에요. node record.mjs로 다시 녹화해 주세요.");
  const offsetMs = raw.scenes[0].startMs;
  const timeline = shiftTimeline(raw);
  const totalMs = timeline.scenes.at(-1).endMs;

  const work = join(out, "compose");
  await mkdir(work, { recursive: true });
  const mask = join(work, "mask.png");
  const bezel = join(work, "bezel.png");
  await roundedPng(mask, PHONE.w, PHONE.h, PHONE.r, false);
  await roundedPng(bezel, PHONE.w + BEZEL.pad * 2, PHONE.h + BEZEL.pad * 2, BEZEL.r, true);

  // 글자 영역은 그림을 시각대로 이어 붙인 영상 하나로 만들어 한 번만 얹는다.
  const panels = await renderPanels(SCENES, SPEAKER, work);
  const states = panelStates(timeline);
  const panelList = join(work, "panels.ffconcat");
  await writeFile(panelList, concatList(states.map((st) => ({ file: panels[st.key], t: st.startMs / 1000 })), totalMs / 1000), "utf-8");

  const args = ["-v", "error", "-y", "-ss", sec(offsetMs), "-t", sec(totalMs), "-i", join(out, "raw.mp4"), "-loop", "1", "-i", mask, "-loop", "1", "-i", bezel];
  args.push("-f", "concat", "-safe", "0", "-i", panelList);
  let next = 4;
  const audio = [];
  for (const l of timeline.lines) {
    const file = join(out, "audio", `${l.id}.mp3`);
    if (await exists(file)) {
      audio.push({ index: next++, startMs: l.startMs });
      args.push("-i", file);
    }
  }
  const T = sec(totalMs);
  const video = [
    `color=c=${COLOR.ground}:s=1920x1080:r=30:d=${T}[bg]`,
    `[1:v]format=gray,scale=${PHONE.w}:${PHONE.h}[m]`,
    `[0:v]scale=${PHONE.w}:${PHONE.h}:flags=lanczos,format=rgba[p0]`,
    `[p0][m]alphamerge[p]`,
    `[bg][2:v]overlay=${PHONE.x - BEZEL.pad}:${PHONE.y - BEZEL.pad}:shortest=1[b1]`,
    `[b1][p]overlay=${PHONE.x}:${PHONE.y}:eof_action=repeat[b2]`,
    `[3:v]fps=30,format=rgba[txt]`,
    `[b2][txt]overlay=0:0:eof_action=repeat[vout]`,
  ].join(";");
  const audioPart = audioFilter(audio);
  const script = join(work, "filter.txt");
  await writeFile(script, audioPart ? `${video};${audioPart}` : video, "utf-8");
  if (!audioPart) args.push("-f", "lavfi", "-t", T, "-i", "anullsrc=r=44100:cl=stereo");
  args.push("-filter_complex_script", script, "-map", "[vout]", "-map", audioPart ? "[aout]" : `${next}:a`);
  args.push("-t", T, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", join(out, "demo.mp4"));
  await run("ffmpeg", args, { maxBuffer: 1 << 24 });
  console.log(`영상 ${(totalMs / 1000).toFixed(1)}초, 음성 ${audio.length}개, 자막 전환 ${states.length}번 → out/demo.mp4`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.stderr || e.message);
    process.exit(1);
  });
}
