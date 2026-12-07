// 녹화한 휴대폰 화면, 장면 자막, 내레이션 음성을 1920×1080 영상 하나로 합친다.
//
//   node compose.mjs   → out/demo.mp4
//
// 읽는 것: out/raw.mp4, out/timeline.json, out/audio/<장면>.mp3(있는 것만), scenes.mjs의 caption
// 화면: 바탕색 위 왼쪽 3/10 지점에 모서리가 둥근 휴대폰 화면, 오른쪽에 장면 번호와 자막.
// 색은 발표 디자인 시스템(docs/design-system.md)을 따른다.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);

const COLOR = { ground: "0xF4F2EC", ink: "0x1A1915", pencil: "0x4F4B42", yellow: "0xFED65C" };
const PHONE = { w: 462, h: 1000, x: 345, y: 40, r: 36 };
const BEZEL = { pad: 12, r: 48 };
const TEXT_X = 900;

// 첫 장면 시작을 0으로 옮긴다(녹화 앞의 빈 화면을 잘라 낸다).
export function shiftTimeline(timeline) {
  const base = timeline[0]?.startMs ?? 0;
  return timeline.map((s) => ({
    id: s.id,
    startMs: s.startMs - base,
    endMs: s.endMs - base,
    narrateMs: s.narrateMs == null ? null : s.narrateMs - base,
  }));
}

// 장면별 음성을 얹을 시각: 내레이션 시작 표시가 있으면 그때, 없으면 장면 시작.
export function audioStarts(timeline) {
  return Object.fromEntries(timeline.map((s) => [s.id, s.narrateMs ?? s.startMs]));
}

// 음성 입력(entries: { index: ffmpeg 입력 번호, startMs })을 장면 시작 시각만큼 늦춰 하나로 섞는다.
export function audioFilter(entries) {
  if (!entries.length) return "";
  const delayed = entries.map((e, k) => `[${e.index}:a]adelay=${e.startMs}|${e.startMs}[a${k}]`);
  const inputs = entries.map((_, k) => `[a${k}]`).join("");
  return `${delayed.join(";")};${inputs}amix=inputs=${entries.length}:normalize=0:dropout_transition=0[aout]`;
}

const sec = (ms) => (ms / 1000).toFixed(3);

// 장면별 자막 그림(입력 번호 inputOf[id])을 그 장면 시간에만 얹는다. 마지막 출력 이름은 [vout].
// 이 컴퓨터의 ffmpeg에는 글자를 그리는 drawtext가 없어서, 자막은 브라우저로 그린 PNG를 쓴다.
export function captionFilter(timeline, inputOf, baseLabel) {
  return timeline
    .map((s, i) => {
      const from = i === 0 ? baseLabel : `c${i - 1}`;
      const to = i === timeline.length - 1 ? "vout" : `c${i}`;
      return `[${from}][${inputOf[s.id]}:v]overlay=0:0:enable='between(t\\,${sec(s.startMs)}\\,${sec(s.endMs)})'[${to}]`;
    })
    .join(";");
}

// 장면 자막 그림(1920×1080, 투명 바탕)을 브라우저로 그린다. 글꼴은 앱과 같은 Pretendard.
async function renderCaptions(scenes, dir) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const files = {};
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const hex = (c) => `#${c.slice(2)}`;
  for (const [i, s] of scenes.entries()) {
    await page.setContent(`<!doctype html><html><head><style>
      html,body{margin:0;background:transparent;font-family:"Pretendard","Pretendard Variable","Apple SD Gothic Neo",sans-serif;}
      .box{position:absolute;left:${TEXT_X}px;top:0;width:${1920 - TEXT_X - 120}px;height:1080px;}
      .brand{position:absolute;top:96px;font-size:34px;font-weight:600;color:${hex(COLOR.pencil)};letter-spacing:-0.3px}
      .bar{position:absolute;top:392px;width:88px;height:10px;background:${hex(COLOR.yellow)};border-radius:5px}
      .num{position:absolute;top:428px;font-size:34px;font-weight:600;color:${hex(COLOR.pencil)};font-variant-numeric:tabular-nums}
      .cap{position:absolute;top:486px;font-size:80px;line-height:1.25;font-weight:800;color:${hex(COLOR.ink)};letter-spacing:-1.6px;word-break:keep-all}
    </style></head><body><div class="box">
      <div class="brand">돌봄수첩</div><div class="bar"></div>
      <div class="num">${String(i + 1).padStart(2, "0")} / ${String(scenes.length).padStart(2, "0")}</div>
      <div class="cap">${esc(s.caption)}</div>
    </div></body></html>`);
    await page.evaluate(() => document.fonts.ready);
    files[s.id] = join(dir, `caption-${s.id}.png`);
    await page.screenshot({ path: files[s.id], omitBackground: true });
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
  const { SCENES } = await import("./scenes.mjs");
  const raw = JSON.parse(await readFile(join(out, "timeline.json"), "utf-8"));
  const offsetMs = raw[0].startMs;
  const timeline = shiftTimeline(raw);
  const totalMs = timeline.at(-1).endMs;

  const work = join(out, "compose");
  await mkdir(work, { recursive: true });
  const mask = join(work, "mask.png");
  const bezel = join(work, "bezel.png");
  await roundedPng(mask, PHONE.w, PHONE.h, PHONE.r, false);
  await roundedPng(bezel, PHONE.w + BEZEL.pad * 2, PHONE.h + BEZEL.pad * 2, BEZEL.r, true);

  const captionPngs = await renderCaptions(SCENES, work);

  const args = ["-v", "error", "-y", "-ss", sec(offsetMs), "-t", sec(totalMs), "-i", join(out, "raw.mp4"), "-loop", "1", "-i", mask, "-loop", "1", "-i", bezel];
  const inputOf = {};
  for (const s of timeline) {
    inputOf[s.id] = 3 + Object.keys(inputOf).length;
    args.push("-loop", "1", "-i", captionPngs[s.id]);
  }
  let next = 3 + timeline.length;
  const audio = [];
  for (const s of timeline) {
    const file = join(out, "audio", `${s.id}.mp3`);
    if (await exists(file)) {
      audio.push({ index: next++, startMs: audioStarts(timeline)[s.id] });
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
    captionFilter(timeline, inputOf, "b2"),
  ].join(";");
  const audioPart = audioFilter(audio);
  const script = join(work, "filter.txt");
  await writeFile(script, audioPart ? `${video};${audioPart}` : video, "utf-8");
  if (!audioPart) args.push("-f", "lavfi", "-t", T, "-i", "anullsrc=r=44100:cl=stereo");
  args.push("-filter_complex_script", script, "-map", "[vout]", "-map", audioPart ? "[aout]" : `${next}:a`);
  args.push("-t", T, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", join(out, "demo.mp4"));
  await run("ffmpeg", args, { maxBuffer: 1 << 24 });
  console.log(`영상 ${(totalMs / 1000).toFixed(1)}초, 음성 ${audio.length}개 → out/demo.mp4`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.stderr || e.message);
    process.exit(1);
  });
}
