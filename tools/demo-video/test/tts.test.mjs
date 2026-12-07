import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fallbackMs, textHash, synthesizeAll, requestFor, USER_AGENT } from "../tts.mjs";

const scenes = [
  { id: "a", narration: "가".repeat(10) },
  { id: "b", narration: "나".repeat(50) },
];

test("음성이 없을 때 장면 길이는 글자당 200ms, 최소 3초", () => {
  assert.equal(fallbackMs("가".repeat(10)), 3000);
  assert.equal(fallbackMs("가".repeat(50)), 10000);
});

test("원고 해시는 12자이고 원고가 바뀌면 달라진다", () => {
  assert.equal(textHash("안녕").length, 12);
  assert.notEqual(textHash("안녕"), textHash("안녕하세요"));
});

test("키가 없으면 API를 부르지 않고 예상 길이를 돌려준다", async () => {
  let calls = 0;
  const outDir = await mkdtemp(join(tmpdir(), "tts-"));
  const got = await synthesizeAll(scenes, { apiKey: "", voiceId: "v", outDir, fetchImpl: async () => (calls++, null) });
  assert.equal(calls, 0);
  assert.deepEqual(got, { a: 3000, b: 10000 });
});

test("같은 원고는 두 번째 실행에서 다시 합성하지 않는다", async () => {
  let calls = 0;
  const outDir = await mkdtemp(join(tmpdir(), "tts-"));
  const fetchImpl = async () => {
    calls++;
    return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  };
  const opts = { apiKey: "k", voiceId: "v", outDir, fetchImpl, measure: async () => 1234 };
  const first = await synthesizeAll(scenes, opts);
  assert.equal(calls, 2);
  assert.deepEqual(first, { a: 1234, b: 1234 });
  await synthesizeAll(scenes, opts);
  assert.equal(calls, 2);
});

test("Typecast 요청: 키 헤더, attribution, 모델, 한국어, 앞뒤 장면 원고로 감정을 맞춤", () => {
  const all = [{ id: "a", narration: "첫째" }, { id: "b", narration: "둘째" }, { id: "c", narration: "셋째" }];
  const { url, init } = requestFor(all, 1, { apiKey: "k", voiceId: "tc_x" });
  assert.equal(url, "https://api.typecast.ai/v1/text-to-speech");
  assert.equal(init.method, "POST");
  assert.equal(init.headers["X-API-KEY"], "k");
  assert.equal(init.headers["User-Agent"], USER_AGENT);
  assert.match(USER_AGENT, /\(source=api-page; generated_by=claude-code\)$/);
  const body = JSON.parse(init.body);
  assert.equal(body.voice_id, "tc_x");
  assert.equal(body.text, "둘째");
  assert.equal(body.model, "ssfm-v31");
  assert.equal(body.language, "kor");
  assert.deepEqual(body.prompt, { emotion_type: "smart", previous_text: "첫째", next_text: "셋째" });
  assert.equal(body.output.audio_format, "mp3");
  assert.equal(body.output.audio_tempo, 0.92);
});
