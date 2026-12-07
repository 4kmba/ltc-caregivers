import { test } from "node:test";
import assert from "node:assert/strict";
import { audioFilter, shiftTimeline, panelStates } from "../compose.mjs";

test("음성은 문장 시작 시각만큼 늦춰 섞는다", () => {
  const f = audioFilter([{ index: 1, startMs: 0 }, { index: 2, startMs: 12500 }]);
  assert.ok(f.includes("adelay=0|0"));
  assert.ok(f.includes("adelay=12500|12500"));
  assert.ok(f.includes("amix=inputs=2"));
});

test("음성이 없으면 오디오 필터도 없다", () => {
  assert.equal(audioFilter([]), "");
});

test("타임라인은 첫 장면 시작을 0으로 옮긴다(장면과 문장 모두)", () => {
  const t = shiftTimeline({
    scenes: [{ id: "a", startMs: 500, endMs: 1500 }, { id: "b", startMs: 1500, endMs: 3000 }],
    lines: [{ id: "a-0", scene: "a", text: "하나", startMs: 600, endMs: 1400 }],
  });
  assert.deepEqual(t.scenes, [{ id: "a", startMs: 0, endMs: 1000 }, { id: "b", startMs: 1000, endMs: 2500 }]);
  assert.deepEqual(t.lines, [{ id: "a-0", scene: "a", text: "하나", startMs: 100, endMs: 900 }]);
});

test("자막 화면: 장면 제목만 → 문장을 말하는 동안 문장 자막 → 다음 문장이 곧 오면 이어서, 멀면 1.5초 뒤 지움", () => {
  const states = panelStates({
    scenes: [{ id: "a", startMs: 0, endMs: 20000 }, { id: "b", startMs: 20000, endMs: 25000 }],
    lines: [
      { id: "a-0", scene: "a", startMs: 1000, endMs: 3000 },
      { id: "a-1", scene: "a", startMs: 3400, endMs: 6000 },
      { id: "a-2", scene: "a", startMs: 15000, endMs: 18000 },
      { id: "b-0", scene: "b", startMs: 20000, endMs: 24000 },
    ],
  });
  assert.deepEqual(states, [
    { key: "scene:a", startMs: 0 },
    { key: "line:a-0", startMs: 1000 },
    { key: "line:a-1", startMs: 3400 },
    { key: "scene:a", startMs: 7500 },
    { key: "line:a-2", startMs: 15000 },
    { key: "scene:a", startMs: 19500 },
    { key: "line:b-0", startMs: 20000 },
  ]);
});
