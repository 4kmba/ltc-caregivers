// 장면별 내레이션 음성을 ElevenLabs로 만들고, 장면마다 음성 길이(ms)를 out/durations.json에 쓴다.
// 녹화(record.mjs)는 이 길이만큼 장면을 멈추고, 합성(compose.mjs)은 음성 파일을 장면 시작 시각에 얹는다.
//
//   node tts.mjs
//
// 키는 tools/demo-video/.env의 ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID에서 읽는다(커밋하지 않음).
// 키가 없으면 음성 없이 글자 수로 계산한 예상 길이만 쓴다. 목소리 id가 없으면 고를 수 있는 목록을 보여 준다.
// 같은 원고는 다시 합성하지 않는다(out/audio/<장면>.<원고 해시>.mp3가 있으면 건너뜀).

import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { copyFile, mkdir, rm, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://api.elevenlabs.io/v1";
const MODEL = "eleven_multilingual_v2";

export function textHash(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

// 음성이 없을 때 쓰는 장면 길이. 한국어 내레이션은 1초에 5자 정도라 글자당 200ms로 잡는다.
export function fallbackMs(text) {
  return Math.max(3000, text.length * 200);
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

export async function synthesizeAll(scenes, { apiKey, voiceId, outDir, fetchImpl = fetch, measure = audioMs }) {
  const durations = {};
  if (!apiKey) {
    for (const s of scenes) durations[s.id] = fallbackMs(s.narration);
    return durations;
  }
  const audioDir = join(outDir, "audio");
  await mkdir(audioDir, { recursive: true });
  for (const s of scenes) {
    const cached = join(audioDir, `${s.id}.${textHash(s.narration)}.mp3`);
    if (!(await exists(cached))) {
      const res = await fetchImpl(`${API}/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
        method: "POST",
        headers: { "xi-api-key": apiKey, "content-type": "application/json", accept: "audio/mpeg" },
        body: JSON.stringify({ text: s.narration, model_id: MODEL }),
      });
      if (!res.ok) throw new Error(`${s.id} 음성을 만들지 못했어요: HTTP ${res.status} ${await res.text()}`);
      await writeFile(cached, Buffer.from(await res.arrayBuffer()));
      console.log(`음성 만듦: ${s.id}`);
    }
    await copyFile(cached, join(audioDir, `${s.id}.mp3`));
    durations[s.id] = await measure(cached);
  }
  return durations;
}

async function listVoices(apiKey) {
  const res = await fetch(`${API}/voices`, { headers: { "xi-api-key": apiKey } });
  if (!res.ok) throw new Error(`목소리 목록을 받지 못했어요: HTTP ${res.status}`);
  const { voices } = await res.json();
  for (const v of voices) console.log(`${v.voice_id}  ${v.name}  ${Object.values(v.labels ?? {}).join(", ")}`);
}

async function main() {
  const here = fileURLToPath(new URL(".", import.meta.url));
  const envFile = join(here, ".env");
  if (await exists(envFile)) process.loadEnvFile(envFile);
  const apiKey = process.env.ELEVENLABS_API_KEY ?? "";
  const voiceId = process.env.ELEVENLABS_VOICE_ID ?? "";
  const outDir = join(here, "out");
  await mkdir(outDir, { recursive: true });

  if (apiKey && !voiceId) {
    console.log("ELEVENLABS_VOICE_ID가 없어요. 아래 목록에서 하나를 골라 .env에 넣어 주세요.\n");
    await listVoices(apiKey);
    process.exit(1);
  }
  if (!apiKey) {
    console.log("ELEVENLABS_API_KEY가 없어 음성 없이 예상 길이만 씁니다.");
  }
  const { SCENES } = await import("./scenes.mjs");
  // 합성은 out/audio/<장면>.mp3가 있으면 얹으므로, 음성 없이 갈 때는 지난 실행의 복사본을 치운다(해시 붙은 원본은 둔다).
  if (!apiKey) for (const s of SCENES) await rm(join(outDir, "audio", `${s.id}.mp3`), { force: true });
  const durations = await synthesizeAll(SCENES, { apiKey, voiceId, outDir });
  await writeFile(join(outDir, "durations.json"), JSON.stringify(durations, null, 2), "utf-8");
  const total = Object.values(durations).reduce((a, b) => a + b, 0);
  console.log(`장면 ${SCENES.length}개, 내레이션 합계 ${(total / 1000).toFixed(1)}초 → out/durations.json`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
