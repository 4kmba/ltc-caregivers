import { test } from "node:test";
import assert from "node:assert/strict";
import { audioFilter, captionFilter, shiftTimeline, audioStarts } from "../compose.mjs";

test("음성은 장면 시작 시각만큼 늦춰 섞는다", () => {
  const f = audioFilter([{ index: 1, startMs: 0 }, { index: 2, startMs: 12500 }]);
  assert.ok(f.includes("adelay=0|0"));
  assert.ok(f.includes("adelay=12500|12500"));
  assert.ok(f.includes("amix=inputs=2"));
});

test("음성이 없으면 오디오 필터도 없다", () => {
  assert.equal(audioFilter([]), "");
});

test("자막 그림은 장면마다 그 시간에만 얹고 마지막 출력은 [vout]", () => {
  const timeline = [{ id: "a", startMs: 0, endMs: 1500 }, { id: "b", startMs: 1500, endMs: 4250 }];
  const f = captionFilter(timeline, { a: 3, b: 4 }, "base");
  assert.equal(
    f,
    "[base][3:v]overlay=0:0:enable='between(t\\,0.000\\,1.500)'[c0];" +
      "[c0][4:v]overlay=0:0:enable='between(t\\,1.500\\,4.250)'[vout]"
  );
});

test("타임라인은 첫 장면 시작을 0으로 옮긴다", () => {
  assert.deepEqual(shiftTimeline([{ id: "a", startMs: 500, endMs: 1500 }, { id: "b", startMs: 1500, endMs: 3000 }]), [
    { id: "a", startMs: 0, endMs: 1000, narrateMs: null },
    { id: "b", startMs: 1000, endMs: 2500, narrateMs: null },
  ]);
});

test("음성은 내레이션 시작 표시가 있으면 그 시각에 얹는다", () => {
  const t = shiftTimeline([{ id: "a", startMs: 500, endMs: 9000, narrateMs: 3500 }, { id: "b", startMs: 9000, endMs: 12000, narrateMs: null }]);
  assert.equal(t[0].narrateMs, 3000);
  assert.equal(t[1].narrateMs, null);
  assert.deepEqual(audioStarts(t), { a: 3000, b: 8500 });
});
