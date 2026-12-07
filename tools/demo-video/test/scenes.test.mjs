import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENES } from "../scenes.mjs";

test("장면은 시나리오 순서대로 일곱 개", () => {
  assert.deepEqual(
    SCENES.map((s) => s.id),
    ["home", "questions", "compare", "record", "two-weeks", "new-record", "share"]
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

test("기록 화면 장면은 AI 대체 문구가 없는지 확인한 뒤 내레이션을 시작한다", async () => {
  for (const id of ["record", "new-record"]) {
    const calls = [];
    const h = new Proxy({}, { get: (_, name) => async (arg) => calls.push(`${String(name)}:${arg ?? ""}`) });
    await SCENES.find((s) => s.id === id).run(h);
    const wait = calls.indexOf("waitFor:가장 먼저 살펴볼 제안");
    const check = calls.indexOf("assertAbsent:AI 연결이 되지 않아");
    const narrate = calls.indexOf("narrate:");
    assert.ok(wait >= 0 && wait < check && check < narrate, `${id}: ${calls.join(" ")}`);
  }
});
