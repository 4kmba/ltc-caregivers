import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENES } from "../scenes.mjs";

test("장면은 시나리오 순서대로 여섯 개", () => {
  assert.deepEqual(
    SCENES.map((s) => s.id),
    ["home", "questions", "compare", "record", "two-weeks", "share"]
  );
});

test("모든 장면에 자막, 원고, 조작이 있다", () => {
  for (const s of SCENES) {
    assert.ok(s.caption.trim(), `${s.id} 자막이 비어 있음`);
    assert.ok(s.narration.trim(), `${s.id} 원고가 비어 있음`);
    assert.equal(typeof s.run, "function", `${s.id} 조작이 함수가 아님`);
  }
});

test("원고 전체는 500자 이상 800자 이하", () => {
  const total = SCENES.reduce((n, s) => n + s.narration.length, 0);
  assert.ok(total >= 500 && total <= 800, `원고 ${total}자`);
});

test("다른 상황 사이에서는 나오지 않는 '지난번에 없던 제안'을 원고에 쓰지 않는다", () => {
  for (const s of SCENES) assert.ok(!s.narration.includes("지난번에 없던 제안"), s.id);
});
