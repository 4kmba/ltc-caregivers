// 내레이션 문장마다 Typecast로 음성을 만들고, 문장별 음성 길이(ms)를 out/durations.json에 쓴다.
// 녹화(record.mjs)는 이 길이로 다음 문장을 언제 말할지 정하고, 합성(compose.mjs)은 음성을 문장 시작 시각에 얹는다.
// 문장 id는 "<장면>-<문장 번호>"(scenes.mjs의 narrationLines)이고 음성 파일은 out/audio/<문장 id>.mp3다.
//
//   node tts.mjs
//
// 키는 tools/demo-video/.env의 TYPECAST_API_KEY에서 읽는다(커밋하지 않음). 목소리는 TYPECAST_VOICE_ID로 바꿀 수 있다.
// 키가 없으면 음성 없이 글자 수로 계산한 예상 길이만 쓴다.
// 같은 문장은 다시 합성하지 않는다(out/audio/<문장 id>.<해시>.mp3가 있으면 건너뜀).
// API 문서: https://typecast.ai/docs/llms.txt

import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { copyFile, mkdir, rm, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://api.typecast.ai/v1/text-to-speech";
const MODEL = "ssfm-v31";
// 화면을 읽을 시간을 주려고 말을 조금 늦춘다.
const TEMPO = 0.92;
// 팀이 고른 목소리(2026-12-07).
export const DEFAULT_VOICE_ID = "tc_6731b3ac075b04a944644234";
// Typecast가 직접 HTTP 호출에 요구하는 출처 표기. source는 API 페이지에서 안내받은 연동, generated_by는 코드를 쓴 도구.
export const USER_AGENT = "typecast-direct/1 node-fetch typecast-integration/1 (source=api-page; generated_by=claude-code)";

export function textHash(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

// 캐시 이름에 쓰는 값: 원고와 목소리, 모델, 출력 설정이 같으면 같은 음성이다.
// 앞뒤 문장(억양 맥락)은 넣지 않는다. 고친 문장만 다시 합성하려는 것이다.
function cacheKey(request) {
  const { prompt, ...rest } = JSON.parse(request.init.body);
  return textHash(JSON.stringify(rest));
}

// 음성이 없을 때 쓰는 문장 길이. 한국어 내레이션은 1초에 5자 정도라 글자당 200ms로 잡는다.
export function fallbackMs(text) {
  return Math.max(1500, text.length * 200);
}

// 문장 i의 합성 요청. 앞뒤 문장을 함께 보내 감정과 억양이 이어지게 한다(smart emotion).
export function requestFor(scenes, i, { apiKey, voiceId }) {
  const body = {
    voice_id: voiceId,
    text: scenes[i].narration,
    model: MODEL,
    language: "kor",
    prompt: {
      emotion_type: "smart",
      ...(i > 0 ? { previous_text: scenes[i - 1].narration } : {}),
      ...(i + 1 < scenes.length ? { next_text: scenes[i + 1].narration } : {}),
    },
    output: { audio_format: "mp3", audio_tempo: TEMPO, target_lufs: -16 },
  };
  return {
    url: API,
    init: {
      method: "POST",
      headers: { "X-API-KEY": apiKey, "Content-Type": "application/json", "User-Agent": USER_AGENT },
      body: JSON.stringify(body),
    },
  };
}

async function exists(path) {
  return access(path).then(
    () => true,
    () => false
  );
}

export async function audioMs(file) {
  const { stdout } = await promisify(execFile)("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Math.round(Number(stdout.trim()) * 1000);
}

export async function synthesizeAll(scenes, { apiKey, voiceId = DEFAULT_VOICE_ID, outDir, fetchImpl = fetch, measure = audioMs }) {
  const durations = {};
  if (!apiKey) {
    for (const s of scenes) await rm(join(outDir, "audio", `${s.id}.mp3`), { force: true });
    for (const s of scenes) durations[s.id] = fallbackMs(s.narration);
    return durations;
  }
  const audioDir = join(outDir, "audio");
  await mkdir(audioDir, { recursive: true });
  // 합성은 out/audio/<문장 id>.mp3를 그대로 얹으므로, 중간에 실패해도 지난 실행의 복사본이 섞이지 않게 먼저 치운다.
  for (const s of scenes) await rm(join(audioDir, `${s.id}.mp3`), { force: true });
  for (const [i, s] of scenes.entries()) {
    const request = requestFor(scenes, i, { apiKey, voiceId });
    const cached = join(audioDir, `${s.id}.${cacheKey(request)}.mp3`);
    if (!(await exists(cached))) {
      const { url, init } = request;
      const res = await fetchImpl(url, init);
      if (!res.ok) throw new Error(`${s.id} 음성을 만들지 못했어요: HTTP ${res.status} ${await res.text?.()}`);
      await writeFile(cached, Buffer.from(await res.arrayBuffer()));
      console.log(`음성 만듦: ${s.id}`);
    }
    await copyFile(cached, join(audioDir, `${s.id}.mp3`));
    durations[s.id] = await measure(cached);
  }
  return durations;
}

async function main() {
  const here = fileURLToPath(new URL(".", import.meta.url));
  const envFile = join(here, ".env");
  if (await exists(envFile)) process.loadEnvFile(envFile);
  const apiKey = process.env.TYPECAST_API_KEY ?? "";
  const voiceId = process.env.TYPECAST_VOICE_ID || DEFAULT_VOICE_ID;
  const outDir = join(here, "out");
  await mkdir(outDir, { recursive: true });

  if (!apiKey) console.log("TYPECAST_API_KEY가 없어 음성 없이 예상 길이만 씁니다.");
  const { SCENES, narrationLines } = await import("./scenes.mjs");
  const lines = narrationLines(SCENES);
  // 합성이 실패하면 지난 길이가 남지 않도록 먼저 지운다. 녹화는 durations.json이 없으면 멈춘다.
  await rm(join(outDir, "durations.json"), { force: true });
  const durations = await synthesizeAll(lines, { apiKey, voiceId, outDir });
  await writeFile(join(outDir, "durations.json"), JSON.stringify(durations, null, 2), "utf-8");
  const total = Object.values(durations).reduce((a, b) => a + b, 0);
  console.log(`문장 ${lines.length}개, 내레이션 합계 ${(total / 1000).toFixed(1)}초 → out/durations.json`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
