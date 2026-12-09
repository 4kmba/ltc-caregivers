import { test } from "node:test";
import assert from "node:assert/strict";
import { audioFilter, shiftTimeline, panelStates, panelSegments, withInterludes } from "../compose.mjs";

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

test("전환 카드가 떠 있는 동안 시작하려던 글자 영역은 카드가 끝난 뒤로 미룬다", () => {
  const frames = [
    { file: "a", t: 0 },
    { file: "b", t: 10 },
    { file: "b0", t: 10.5 },
    { file: "c", t: 20 },
  ];
  const out = withInterludes(frames, [{ file: "card", t: 10, ms: 2000 }]);
  assert.deepEqual(out, [
    { file: "a", t: 0 },
    { file: "card", t: 10 },
    { file: "b0", t: 12 },
    { file: "c", t: 20 },
  ]);
});

test("글자 영역 그림은 30fps 프레임 수로 나누고, 한 프레임도 안 되는 그림은 뺀다", () => {
  const segs = panelSegments([{ file: "a", t: 0 }, { file: "b", t: 1.001 }, { file: "c", t: 1.002 }], 2);
  assert.deepEqual(segs, [{ file: "a", frames: 30 }, { file: "c", frames: 30 }]);
});
