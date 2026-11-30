import assert from "node:assert/strict";
import { test } from "node:test";
import { carryChecks, changedAnswers, createNotebook } from "../src/notebook.mjs";

// Map으로 만든 가짜 저장소. 브라우저의 localStorage와 같은 세 메서드만 가진다.
const KEY = "dolbom.pages.v1";
function fakeStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
  };
}
const page = (extra = {}) => ({ date: "2026-11-25", situation: "fall", answers: { grade: "3" }, methodId: null, items: [], opened: [], checks: [], ...extra });
function clockedNotebook(storage) {
  let t = 0;
  const book = createNotebook(storage, () => ++t);
  return book;
}

test("저장한 페이지를 최신 순으로 돌려준다", () => {
  const book = clockedNotebook(fakeStorage());
  const first = book.savePage(page({ situation: "A" }));
  const second = book.savePage(page({ situation: "B" }));
  assert.deepEqual(book.listPages().map((p) => p.id), [second, first]);
  assert.equal(book.getPage(first).createdAt, 1);
});

test("지우면 그 페이지만 사라진다", () => {
  const book = clockedNotebook(fakeStorage());
  const a = book.savePage(page());
  const b = book.savePage(page());
  assert.equal(book.deletePage(a), true);
  assert.deepEqual(book.listPages().map((p) => p.id), [b]);
  assert.equal(book.deletePage("없는 id"), false);
});

test("모두 지우면 저장소 키가 없다", () => {
  const storage = fakeStorage();
  const book = clockedNotebook(storage);
  book.savePage(page());
  book.clearAll();
  assert.equal(storage.getItem(KEY), null);
});

test("지난번 답을 돌려준다", () => {
  const book = clockedNotebook(fakeStorage());
  assert.equal(book.lastAnswers(), null);
  book.savePage(page({ answers: { grade: "2" } }));
  book.savePage(page({ answers: { grade: "3" } }));
  assert.deepEqual(book.lastAnswers(), { grade: "3" });
});

test("바뀐 답만 고른다", () => {
  const prev = { grade: "3", care: "home" };
  const next = { grade: "3", care: "facility" };
  assert.deepEqual(changedAnswers(prev, next), [{ key: "care", before: "home", after: "facility" }]);
  assert.deepEqual(changedAnswers(null, next), []);
  assert.deepEqual(changedAnswers({ a: [1, 2] }, { a: [1, 2], b: "x" }), [{ key: "b", before: undefined, after: "x" }]);
  assert.deepEqual(changedAnswers({ a: [1] }, { a: [1, 2] }).map((c) => c.key), ["a"]);
  assert.deepEqual(changedAnswers({ old: 1 }, {}).map((c) => c.key), ["old"]);
});

test("끝낸 일은 체크를 남기고 새 일에 표시한다", () => {
  const prevPage = { items: [{ card_id: "A" }], checks: ["A"] };
  const result = carryChecks(prevPage, [{ card_id: "A" }, { card_id: "B" }]);
  assert.equal(result[0].done, true);
  assert.equal(result[0].isNew, undefined);
  assert.equal(result[1].isNew, true);
  assert.equal(result[1].done, undefined);
});

test("첫 페이지에서는 새로 추가됨 표시를 붙이지 않는다", () => {
  const result = carryChecks(null, [{ card_id: "A" }]);
  assert.equal(result[0].isNew, undefined);
});

test("carryChecks는 원본을 바꾸지 않는다", () => {
  const next = [{ card_id: "A" }];
  carryChecks({ items: [], checks: ["A"] }, next);
  assert.deepEqual(next, [{ card_id: "A" }]);
});

test("깨진 값이면 빈 기록", () => {
  const storage = fakeStorage();
  storage.setItem(KEY, "not json");
  const book = clockedNotebook(storage);
  assert.deepEqual(book.listPages(), []);
  assert.equal(book.lastAnswers(), null);
});

test("다른 version 값이면 빈 기록", () => {
  const storage = fakeStorage();
  storage.setItem(KEY, JSON.stringify({ version: 2, pages: [{ id: "x", createdAt: 1 }] }));
  assert.deepEqual(clockedNotebook(storage).listPages(), []);
  storage.setItem(KEY, JSON.stringify({ version: 1, pages: "no" }));
  assert.deepEqual(clockedNotebook(storage).listPages(), []);
});

test("배열 안의 객체가 아닌 항목은 버린다", () => {
  const storage = fakeStorage();
  storage.setItem(KEY, JSON.stringify({ version: 1, pages: [1, null, "s", { id: "ok", createdAt: 1 }] }));
  assert.deepEqual(clockedNotebook(storage).listPages().map((p) => p.id), ["ok"]);
});

test("updatePage는 id와 createdAt을 바꾸지 못한다", () => {
  const book = clockedNotebook(fakeStorage());
  const id = book.savePage(page());
  const updated = book.updatePage(id, { id: "다른", createdAt: 999, checks: ["A"] });
  assert.equal(updated.id, id);
  assert.equal(updated.createdAt, 1);
  assert.deepEqual(book.getPage(id).checks, ["A"]);
  assert.equal(book.updatePage("없는 id", { checks: [] }), null);
});

test("저장소가 던지면 savePage는 null, 나머지는 빈 기록", () => {
  const broken = {
    getItem: () => { throw new Error("denied"); },
    setItem: () => { throw new Error("quota"); },
    removeItem: () => { throw new Error("denied"); },
  };
  const book = createNotebook(broken, () => 1);
  assert.equal(book.savePage(page()), null);
  assert.deepEqual(book.listPages(), []);
  assert.equal(book.getPage("x"), null);
  assert.doesNotThrow(() => book.clearAll());
});

test("손으로 고친 페이지에서도 carryChecks가 던지지 않는다", () => {
  const next = [{ card_id: "A" }, null, 3, { card_id: "B" }];
  for (const prevPage of [{ checks: 5, items: [] }, { checks: [], items: {} }, { checks: ["A"], items: [null] }]) {
    const result = carryChecks(prevPage, next);
    assert.deepEqual(result.map((x) => x.card_id), ["A", "B"]);
  }
  assert.equal(carryChecks({ checks: ["A"], items: [null] }, next)[0].done, true);
});

test("객체가 아닌 값이면 changedAnswers는 빈 목록", () => {
  assert.deepEqual(changedAnswers("x", { a: 1 }), []);
  assert.deepEqual(changedAnswers({ a: 1 }, null), []);
  assert.deepEqual(changedAnswers([1], { a: 1 }), []);
});

test("createdAt이 같으면 나중에 저장한 것이 먼저 온다", () => {
  const book = createNotebook(fakeStorage(), () => 7);
  const a = book.savePage(page());
  const b = book.savePage(page());
  assert.deepEqual(book.listPages().map((p) => p.id), [b, a]);
});

test("같은 상황의 가장 최근 페이지만 고른다", async () => {
  const { lastPageOfSituation } = await import("../src/notebook.mjs");
  const pages = [{ id: "3", situation: "fall" }, { id: "2", situation: "worse" }, { id: "1", situation: "fall" }];
  assert.equal(lastPageOfSituation(pages, "worse").id, "2");
  assert.equal(lastPageOfSituation(pages, "fall").id, "3");
  assert.equal(lastPageOfSituation(pages, "other"), null);
  assert.equal(lastPageOfSituation(null, "fall"), null);
});

// ---- 메모(spec-daily-note) ----
import { todayKey } from "../src/notebook.mjs";

function throwingStorage() {
  const s = fakeStorage();
  s.setItem = () => {
    throw new Error("quota");
  };
  return s;
}

test("todayKey는 현지 날짜를 쓴다", () => {
  assert.equal(todayKey(new Date(2026, 10, 30, 23, 59).getTime()), "2026-11-30");
  assert.equal(todayKey(new Date(2026, 11, 1, 0, 1).getTime()), "2026-12-01");
});

test("같은 날 saveMemo는 하나만 만들고 createdAt을 지킨다", () => {
  const book = clockedNotebook(fakeStorage());
  const id1 = book.saveMemo("2026-11-30", { text: "처음" });
  const id2 = book.saveMemo("2026-11-30", { text: "고친 글" });
  const memos = book.listPages().filter((p) => p.type === "memo");
  assert.equal(memos.length, 1);
  assert.equal(id1, id2);
  assert.equal(memos[0].createdAt, 1);
  assert.equal(memos[0].text, "고친 글");
  assert.equal(book.memoOfDay("2026-11-30").id, id1);
  assert.equal(book.memoOfDay("2026-12-01"), null);
});

test("addMemoAsk는 같은 질문을 한 번만 남긴다", () => {
  const book = clockedNotebook(fakeStorage());
  book.addMemoAsk("2026-11-30", { query: "약을 안 드세요", found: [{ qaId: "a", q: "q", a: "a" }] });
  book.addMemoAsk("2026-11-30", { query: " 약을 안 드세요 ", found: [{ qaId: "b", q: "q", a: "a" }] });
  book.addMemoAsk("2026-11-30", { query: "등급은요", found: [] });
  const memo = book.memoOfDay("2026-11-30");
  assert.equal(memo.asked.length, 2);
  assert.equal(memo.asked[0].found[0].qaId, "b");
  assert.equal(memo.text, "");
});

test("메모가 가장 최근이어도 lastAnswers는 기록의 답", () => {
  const book = clockedNotebook(fakeStorage());
  book.savePage(page({ answers: { grade: "2" } }));
  book.saveMemo("2026-11-30", { text: "메모" });
  assert.deepEqual(book.lastAnswers(), { grade: "2" });
});

test("메모만 있으면 lastAnswers는 null", () => {
  const book = clockedNotebook(fakeStorage());
  book.saveMemo("2026-11-30", { text: "메모", answers: { grade: "1" } });
  assert.equal(book.lastAnswers(), null);
});

test("저장소가 던지면 saveMemo와 addMemoAsk는 null", () => {
  const book = clockedNotebook(throwingStorage());
  assert.equal(book.saveMemo("2026-11-30", { text: "x" }), null);
  assert.equal(book.addMemoAsk("2026-11-30", { query: "x", found: [] }), null);
});

test("저장된 메모의 asked가 목록이 아니어도 addMemoAsk는 멈추지 않는다", () => {
  const storage = fakeStorage();
  storage.setItem(KEY, JSON.stringify({ version: 1, pages: [{ type: "memo", day: "2026-11-30", text: "", asked: "깨진 값", id: "m", createdAt: 1 }] }));
  const book = createNotebook(storage, () => 2);
  assert.equal(book.addMemoAsk("2026-11-30", { query: "질문", found: [] }), "m");
  assert.equal(book.memoOfDay("2026-11-30").asked.length, 1);
});

test("같은 질문을 다시 찾으면 가장 최근 것으로 맨 뒤에 둔다", () => {
  const book = clockedNotebook(fakeStorage());
  book.addMemoAsk("2026-11-30", { query: "가", found: [] });
  book.addMemoAsk("2026-11-30", { query: "나", found: [] });
  book.addMemoAsk("2026-11-30", { query: "가", found: [] });
  assert.deepEqual(book.memoOfDay("2026-11-30").asked.map((a) => a.query), ["나", "가"]);
});
