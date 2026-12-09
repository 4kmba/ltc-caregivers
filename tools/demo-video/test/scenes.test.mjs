import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENES, narrationLines } from "../scenes.mjs";

// run(h)이 부른 도구를 순서대로 적는 가짜 도구 모음
async function callsOf(scene) {
  const calls = [];
  const h = new Proxy({}, { get: (_, name) => async (arg) => calls.push(`${String(name)}:${arg ?? ""}`) });
  await scene.run(h);
  return calls;
}

test("장면은 시나리오 순서대로 일곱 개", () => {
  assert.deepEqual(
    SCENES.map((s) => s.id),
    ["home", "questions", "compare", "record", "two-weeks", "new-record", "share"]
  );
});

test("모든 장면에 자막, 문장 목록, 조작이 있다", () => {
  for (const s of SCENES) {
    assert.ok(s.caption.trim(), `${s.id} 자막이 비어 있음`);
    assert.ok(s.lines.length && s.lines.every((l) => l.trim()), `${s.id} 문장이 비어 있음`);
    assert.equal(typeof s.run, "function", `${s.id} 조작이 함수가 아님`);
  }
});

test("원고 전체는 300자 이상 550자 이하이고, 한 문장은 자막으로 읽을 만큼 짧다", () => {
  const all = SCENES.flatMap((s) => s.lines);
  const total = all.reduce((n, l) => n + l.length, 0);
  assert.ok(total >= 300 && total <= 550, `원고 ${total}자`);
  for (const l of all) assert.ok(l.length <= 60, `너무 긴 문장: ${l}`);
});

test("장면마다 모든 문장을 원고 순서대로 한 번씩 말한다", async () => {
  for (const s of SCENES) {
    const said = (await callsOf(s)).filter((c) => c.startsWith("say:")).map((c) => c.slice(4));
    assert.deepEqual(said, s.lines, s.id);
  }
});

test("음성 파일 목록은 장면-번호 이름으로 문장을 이어 붙인다", () => {
  const lines = narrationLines([{ id: "a", lines: ["하나", "둘"] }, { id: "b", lines: ["셋"] }]);
  assert.deepEqual(lines, [
    { id: "a-0", narration: "하나", scene: "a" },
    { id: "a-1", narration: "둘", scene: "a" },
    { id: "b-0", narration: "셋", scene: "b" },
  ]);
});

test("화자 설정은 말하는 사람과 어르신을 함께 적는다", async () => {
  const { SPEAKER } = await import("../scenes.mjs");
  assert.ok(SPEAKER.me.trim() && SPEAKER.parent.length >= 3, JSON.stringify(SPEAKER));
});

test("문장을 말할 때는 그 문장이 설명하는 화면 영역을 가리킨다(첫 장면의 상황 소개 문장은 빼고)", async () => {
  for (const s of SCENES) {
    const calls = await callsOf(s);
    const saids = calls.map((c, i) => [c, i]).filter(([c]) => c.startsWith("say:"));
    for (const [c, i] of saids) {
      if (s.id === "home" && i < calls.findIndex((x) => x.startsWith("spot:"))) continue;
      assert.ok(calls.slice(0, i + 1).some((x) => x.startsWith("spot:")) || calls.slice(i).some((x) => x.startsWith("spot:")), `${s.id} ${c}`);
    }
    assert.ok(calls.some((x) => x.startsWith("spot:")), `${s.id}에 하이라이트가 없음`);
  }
});

test("다른 상황 사이에서는 나오지 않는 '지난번에 없던 제안'을 원고에 쓰지 않는다", () => {
  for (const s of SCENES) for (const l of s.lines) assert.ok(!l.includes("지난번에 없던 제안"), s.id);
});

test("기록 화면 장면은 AI 답을 기다리고 대체 문구가 없는지 확인한 뒤에 결과를 설명한다", async () => {
  for (const id of ["record", "new-record"]) {
    const calls = await callsOf(SCENES.find((s) => s.id === id));
    const wait = calls.indexOf("skipWait:가장 먼저 살펴볼 제안");
    const check = calls.indexOf("assertAbsent:AI 연결이 되지 않아");
    const saysAfterWait = calls.slice(wait + 1).findIndex((c) => c.startsWith("say:")) + wait + 1;
    assert.ok(wait >= 0 && wait < check && check < saysAfterWait, `${id}: ${calls.join(" ")}`);
  }
});

test("장면마다 발표자 대본(talk)이 있고, 장면 대본을 모두 말하면 2분 안쪽이다", async () => {
  const { talkMs } = await import("../record.mjs");
  for (const s of SCENES) assert.ok(s.talk?.trim(), `${s.id} 대본이 비어 있음`);
  const total = SCENES.reduce((n, s) => n + talkMs(s.talk), 0);
  assert.ok(total <= 115000, `대본 ${Math.round(total / 1000)}초`);
});
