// 장면 목록대로 돌봄수첩을 눌러 가며 휴대폰 화면을 녹화한다.
// 장면 안에서 h.say("문장")를 부른 시각을 그 문장이 시작하는 시각으로 적는다. 문장 길이는 out/durations.json에서 읽고,
// 앞 문장이 끝나기 전에는 다음 문장을 시작하지 않는다(화면 조작이 말을 기다린다). 합성할 때 음성과 자막을 이 시각에 얹는다.
//
//   node record.mjs            (먼저 녹화용 서버를 켠다: launch.json의 dolbom-demo, 포트 8790)
//   BASE_URL=http://localhost:8790 node record.mjs
//
// 결과: out/raw.mp4 (780×1688, 30fps),
//       out/timeline.json = { scenes: [{ id, startMs, endMs }], lines: [{ id, scene, text, startMs, endMs }] } (영상 시작 기준)
// 매번 새 브라우저 컨텍스트로 시작하므로 지난 녹화의 기록이 남지 않는다.
// Playwright의 recordVideo는 2배 해상도를 담지 못해(CSS 크기로만 찍힘), 브라우저가 화면이 바뀔 때마다
// 보내 주는 프레임(CDP Page.startScreencast)을 받아 ffmpeg로 이어 붙인다.

import { chromium } from "playwright";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TAP_REST_MS = 600;
const SCROLL_MS = 900;

// 문장 사이에 두는 숨. 이보다 짧으면 앞 문장과 붙어 들린다.
const LINE_GAP_MS = 350;
// 장면의 마지막 문장이 끝난 뒤, 다음 장면으로 넘어가기 전에 쉬는 시간.
const SCENE_TAIL_MS = 900;

// 지금(nowMs) 부른 문장이 언제 시작하고 끝나는지. 앞 문장(prevEndMs)이 아직 안 끝났으면 끝나고 숨을 쉰 뒤 시작한다.
export function scheduleSay(nowMs, prevEndMs, durMs) {
  const startMs = prevEndMs == null ? nowMs : Math.max(nowMs, prevEndMs + LINE_GAP_MS);
  return { startMs, endMs: startMs + durMs };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 받은 프레임(시각 순서)으로 ffmpeg concat 목록을 만든다. 프레임마다 다음 프레임까지 보인다.
// frames: [{ file, t /* 초, 영상 시작 기준 */ }], endT: 마지막 프레임이 보일 끝 시각(초)
export function concatList(frames, endT) {
  const lines = ["ffconcat version 1.0"];
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].t : endT;
    lines.push(`file '${f.file}'`, `duration ${Math.max(0.001, next - f.t).toFixed(3)}`);
  });
  // concat은 마지막 항목의 duration을 무시하므로 마지막 프레임을 한 번 더 적는다.
  if (frames.length) lines.push(`file '${frames.at(-1).file}'`);
  return lines.join("\n") + "\n";
}

// 화면에서 글자로 요소를 찾아 표시해 두는 함수. 브라우저 안에서 실행된다.
// 버튼·링크·보기 중 보이는 것에서, 글자가 같은 것을 먼저, 없으면 그 글자로 시작하는 것을 고른다.
function markByText([text, mark]) {
  const sel = "button, a, label, summary, [role=radio], [role=checkbox], [aria-pressed], [aria-checked]";
  const visible = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || e.getClientRects().length);
  const norm = (e) => e.textContent.replace(/\s+/g, " ").trim();
  const el = visible.find((e) => norm(e) === text) ?? visible.find((e) => norm(e).startsWith(text));
  if (!el) return false;
  el.setAttribute(mark, "");
  return true;
}

// 글자가 들어 있는 가장 안쪽 요소를 표시한다(스크롤 목표).
function markContaining([text, mark]) {
  const all = [...document.querySelectorAll("main *")].filter((e) => e.textContent.includes(text) && e.getClientRects().length);
  const el = all.find((e) => ![...e.children].some((c) => c.textContent.includes(text))) ?? all.at(-1);
  if (!el) return false;
  el.setAttribute(mark, "");
  return true;
}

// 하이라이트 대상 표시. 브라우저 안에서 실행된다. css=면 선택자, 아니면 글자가 든 가장 안쪽 요소에서
// 가장 가까운 sel 요소(sel이 없으면 그 요소, 버튼 글자면 그 버튼)를 고른다.
function markSpot([text, sel, mark]) {
  document.querySelectorAll(`[${mark}]`).forEach((e) => e.removeAttribute(mark));
  let el = null;
  if (text.startsWith("css=")) el = document.querySelector(text.slice(4));
  else {
    const all = [...document.querySelectorAll("body *")].filter(
      (e) => e.textContent.includes(text) && e.getClientRects().length && !e.closest("[data-demo-spotlight]")
    );
    // 글자가 여러 곳에 있으면(머리글의 상황 이름 등) sel 안에 있는 것을 고른다.
    const inners = all.filter((e) => ![...e.children].some((c) => c.textContent.includes(text)));
    const inner = (sel ? inners.find((e) => e.closest(sel)) : inners[0]) ?? all.at(-1);
    el = inner && (sel ? inner.closest(sel) : inner.closest("button, a") ?? inner);
  }
  if (!el) return false;
  el.setAttribute(mark, "");
  return true;
}

// 하이라이트 틀을 화면에 한 번 깔아 둔다. 표시된 요소를 매 프레임 따라가고, 요소가 사라지면 숨는다.
function installSpotlight(mark) {
  if (window.__spotlight) return;
  const box = document.createElement("div");
  box.setAttribute("data-demo-spotlight", "");
  box.style.cssText =
    "position:fixed;pointer-events:none;z-index:99998;border:3px solid #FED65C;border-radius:14px;" +
    "box-shadow:0 0 0 4px rgba(254,214,92,.35),0 0 0 4000px rgba(26,25,21,.30);opacity:0;transition:opacity .25s ease;";
  document.body.appendChild(box);
  window.__spotlight = box;
  const pad = 6;
  const tick = () => {
    const el = document.querySelector(`[${mark}]`);
    if (el && el.isConnected && el.getClientRects().length) {
      const r = el.getBoundingClientRect();
      Object.assign(box.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`, opacity: "1" });
    } else box.style.opacity = "0";
    requestAnimationFrame(tick);
  };
  tick();
}

function makeHelpers(page, voice) {
  const MARK = "data-demo-target";
  const target = page.locator(`[${MARK}]`).first();
  const clearMark = () => page.evaluate((m) => document.querySelectorAll(`[${m}]`).forEach((e) => e.removeAttribute(m)), MARK);

  async function smoothIntoView() {
    const inView = await target.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return r.top >= 60 && r.bottom <= innerHeight - 110;
    });
    if (!inView) {
      await target.evaluate((e) => e.scrollIntoView({ behavior: "smooth", block: "center" }));
      await sleep(SCROLL_MS);
    }
  }

  // 누른 자리에 잠깐 동그라미를 띄워, 영상에서 어디를 눌렀는지 보이게 한다.
  async function ripple() {
    const box = await target.boundingBox();
    if (!box) return;
    await page.evaluate(({ x, y }) => {
      const d = document.createElement("div");
      d.style.cssText = `position:fixed;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(0,0,0,.18);border:2px solid rgba(0,0,0,.35);pointer-events:none;z-index:99999;transition:transform .45s ease-out,opacity .45s ease-out;`;
      document.body.appendChild(d);
      requestAnimationFrame(() => {
        d.style.transform = "scale(1.6)";
        d.style.opacity = "0";
      });
      setTimeout(() => d.remove(), 500);
    }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }

  return {
    async tap(text) {
      await clearMark();
      if (text.startsWith("css=")) {
        await page.evaluate(([s, m]) => document.querySelector(s)?.setAttribute(m, ""), [text.slice(4), MARK]);
      } else {
        const ok = await page.evaluate(markByText, [text, MARK]);
        if (!ok) throw new Error(`"${text}"를 화면에서 찾지 못했어요 (${page.url()})`);
      }
      await smoothIntoView();
      await ripple();
      await target.click();
      await sleep(TAP_REST_MS);
    },
    async type(text) {
      await page.keyboard.type(text, { delay: 90 });
    },
    pause: (ms) => sleep(ms),
    async scrollTo(text) {
      await clearMark();
      const ok = await page.evaluate(markContaining, [text, MARK]);
      if (!ok) throw new Error(`"${text}"까지 내리지 못했어요 (${page.url()})`);
      await target.evaluate((e) => e.scrollIntoView({ behavior: "smooth", block: "center" }));
      await sleep(SCROLL_MS);
    },
    say: (text) => voice.say(text),
    // 문장이 설명하는 화면 영역에 노란 틀을 두르고 나머지를 살짝 어둡게 한다. null이면 지운다.
    async spot(text, sel) {
      const SPOT = "data-demo-spot";
      await page.evaluate(installSpotlight, SPOT);
      if (text == null) {
        await page.evaluate((m) => document.querySelectorAll(`[${m}]`).forEach((e) => e.removeAttribute(m)), SPOT);
        return;
      }
      const ok = await page.evaluate(markSpot, [text, sel ?? null, SPOT]);
      if (!ok) throw new Error(`"${text}"${sel ? `(${sel})` : ""}를 가리키지 못했어요 (${page.url()})`);
      const spot = page.locator(`[${SPOT}]`).first();
      const inView = await spot.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return r.top >= 40 && r.bottom <= innerHeight - 40;
      });
      if (!inView) {
        await spot.evaluate((e) => e.scrollIntoView({ behavior: "smooth", block: e.getBoundingClientRect().height > innerHeight * 0.7 ? "start" : "center" }));
        await sleep(SCROLL_MS);
      }
    },
    waitSpoken: () => voice.waitSpoken(),
    // 이 글자가 화면에 있으면 녹화를 멈춘다(예: AI 대체 화면의 "AI 연결이 되지 않아").
    async assertAbsent(text) {
      const found = await page.evaluate((t) => document.body.innerText.includes(t), text);
      if (found) throw new Error(`화면에 "${text}"가 나와 녹화를 멈춰요. AI 키와 서버 로그를 확인해 주세요.`);
    },
    async waitFor(text, ms = 15000) {
      await page.waitForFunction((t) => document.body.innerText.includes(t), text, { timeout: ms });
      await sleep(300);
    },
  };
}

async function main() {
  const here = fileURLToPath(new URL(".", import.meta.url));
  const outDir = join(here, "out");
  const baseUrl = process.env.BASE_URL ?? "http://localhost:8790";
  const { SCENES } = await import("./scenes.mjs");

  // 지난 녹화 결과가 남아 있으면 실패한 녹화를 성공한 것으로 착각하기 쉬워 먼저 지운다.
  await rm(join(outDir, "raw.mp4"), { force: true });
  await rm(join(outDir, "timeline.json"), { force: true });
  let durations;
  try {
    durations = JSON.parse(await readFile(join(outDir, "durations.json"), "utf-8"));
  } catch {
    throw new Error("out/durations.json이 없어요. 먼저 node tts.mjs를 실행해 주세요.");
  }
  try {
    await fetch(baseUrl);
  } catch {
    throw new Error(`${baseUrl}에 연결하지 못했어요. 녹화용 서버(dolbom-demo)를 먼저 켜 주세요.`);
  }

  const frameDir = join(outDir, "frames");
  await rm(frameDir, { recursive: true, force: true });
  await mkdir(frameDir, { recursive: true });

  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "ko-KR" });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
  const page = await context.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.waitForSelector("text=우리 상황에 맞는 제안 받기");

  // 프레임 시각(metadata.timestamp)은 벽시계 초라, 장면 시작 시각도 같은 시계(Date.now)로 잰다.
  const cdp = await context.newCDPSession(page);
  const frames = [];
  let firstTs = null;
  const writes = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    const ts = metadata.timestamp ?? Date.now() / 1000;
    if (firstTs === null) firstTs = ts;
    const file = `${String(frames.length).padStart(6, "0")}.jpg`;
    frames.push({ file, t: ts - firstTs });
    writes.push(writeFile(join(frameDir, file), Buffer.from(data, "base64")));
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
  // 첫 프레임이 올 때까지 기다린다(첫 화면이 그대로면 프레임이 하나만 온다).
  const waitFrom = Date.now();
  while (firstTs === null) {
    if (Date.now() - waitFrom > 5000) throw new Error("브라우저 화면 프레임이 오지 않아요.");
    await sleep(50);
  }
  const t0 = firstTs * 1000;

  const { narrationLines } = await import("./scenes.mjs");
  const known = new Set(narrationLines(SCENES).map((l) => l.id));
  const missing = [...known].filter((id) => durations[id] == null);
  if (missing.length) throw new Error(`out/durations.json에 없는 문장이 있어요(${missing.join(", ")}). 먼저 node tts.mjs를 실행해 주세요.`);

  // 문장 시각은 영상 시작(t0) 기준 ms로 적는다.
  const lines = [];
  const voice = {
    scene: null,
    next: 0,
    prevEnd: null, // 마지막 문장이 끝나는 벽시계 ms
    async say(text) {
      const scene = this.scene;
      const expected = scene.lines[this.next];
      if (text !== expected) throw new Error(`${scene.id} 장면의 ${this.next + 1}번째 문장은 "${expected}"인데 "${text}"를 말하려 했어요.`);
      const id = `${scene.id}-${this.next}`;
      const { startMs, endMs } = scheduleSay(Date.now(), this.prevEnd, durations[id]);
      await sleep(Math.max(0, startMs - Date.now()));
      lines.push({ id, scene: scene.id, text, startMs: Math.round(startMs - t0), endMs: Math.round(endMs - t0) });
      this.prevEnd = endMs;
      this.next++;
    },
    async waitSpoken() {
      if (this.prevEnd != null) await sleep(Math.max(0, this.prevEnd - Date.now()));
    },
  };
  const h = makeHelpers(page, voice);
  const scenes = [];
  try {
    for (const scene of SCENES) {
      const start = Date.now();
      voice.scene = scene;
      voice.next = 0;
      await scene.run(h);
      if (voice.next !== scene.lines.length) throw new Error(`${scene.id} 장면에서 말하지 않은 문장이 있어요: "${scene.lines[voice.next]}"`);
      await sleep(Math.max(0, voice.prevEnd + SCENE_TAIL_MS - Date.now()));
      scenes.push({ id: scene.id, startMs: Math.round(start - t0), endMs: Math.round(Date.now() - t0) });
      console.log(`${scene.id}: ${((Date.now() - start) / 1000).toFixed(1)}초`);
    }
  } finally {
    await cdp.send("Page.stopScreencast").catch(() => {});
    await context.close();
    await browser.close();
    await Promise.all(writes);
  }
  const endT = scenes.at(-1).endMs / 1000;
  await writeFile(join(frameDir, "list.ffconcat"), concatList(frames, endT), "utf-8");
  await promisify(execFile)("ffmpeg", [
    "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(frameDir, "list.ffconcat"),
    "-vf", "fps=30,scale=780:1688:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-crf", "14", "-preset", "medium",
    join(outDir, "raw.mp4"),
  ]);
  await writeFile(join(outDir, "timeline.json"), JSON.stringify({ scenes, lines }, null, 2), "utf-8");
  const total = scenes.at(-1).endMs - scenes[0].startMs;
  console.log(`녹화 ${(total / 1000).toFixed(1)}초, 프레임 ${frames.length}장 → out/raw.mp4, out/timeline.json`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
