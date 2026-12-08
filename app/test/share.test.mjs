import assert from "node:assert/strict";
import { test } from "node:test";
import { loadContent, visibleContent } from "../src/content.mjs";
import { shareText } from "../src/share.mjs";

// 카톡으로 보낼 글(통합 스펙 3절 12번). 화면에 나오는 내용만 쓴다.
const content = visibleContent(loadContent());
const ltc = content.sources.find((s) => s.id === "ltc");
const page = (extra = {}) => ({
  situation: "fall",
  situationTitle: "갑자기 넘어지셨어요",
  compare: true,
  methodTitle: "방문요양 시간 늘리기",
  summary: "넘어진 뒤 혼자 일어나지 못하셨어요.",
  items: [{ card_id: "S2-05" }, { card_id: "S2-03" }],
  ...extra,
});

test("날짜, 상황, 첫 제안, 연락처 번호가 들어간다", () => {
  const text = shareText(page(), content, { dateText: "2026년 11월 30일" });
  assert.match(text, /2026년 11월 30일/);
  assert.match(text, /갑자기 넘어지셨어요/);
  assert.match(text, /넘어진 뒤 혼자 일어나지 못하셨어요/);
  assert.match(text, /방문요양 시간 늘리기/);
  assert.match(text, /가장 먼저 살펴볼 제안: 복지용구로/);
  assert.ok(text.includes(ltc.phone), text);
  assert.match(text, /신청하기 전에 국민건강보험공단/);
});

test("확인 전 자료의 번호는 넣지 않는다", () => {
  const cards = content.cards.map((c) => (c.id === "S2-05" ? { ...c, contact_ids: ["ltc", "zzz_unverified"] } : c));
  const text = shareText(page(), { ...content, cards }, { dateText: "오늘" });
  assert.equal(text.split("\n").filter((l) => l.startsWith("- ")).length, 1);
});

test("첫 제안이 화면에서 빠졌으면 그 줄과 연락할 곳을 생략하고 멈추지 않는다", () => {
  const text = shareText(page({ items: [{ card_id: "없는카드" }] }), content, { dateText: "오늘" });
  assert.doesNotMatch(text, /가장 먼저 살펴볼 제안/);
  assert.doesNotMatch(text, /연락할 곳/);
  assert.match(text, /갑자기 넘어지셨어요/);
});

test("링크 주소가 없다", () => {
  assert.doesNotMatch(shareText(page(), content, { dateText: "오늘" }), /https?:/);
});

test("첫 제안이 빠졌으면 화면처럼 다음으로 보이는 제안을 쓴다", () => {
  const text = shareText(page({ items: [{ card_id: "없는카드" }, { card_id: "S2-05" }] }), content, { dateText: "오늘" });
  assert.match(text, /가장 먼저 살펴볼 제안: 복지용구로/);
});
