import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fallbackMs, textHash, synthesizeAll } from "../tts.mjs";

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
