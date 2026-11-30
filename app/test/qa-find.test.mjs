import assert from "node:assert/strict";
import { test } from "node:test";
import { loadContent, visibleContent } from "../src/content.mjs";
import { readFileSync } from "node:fs";
import { findQa, topicGroups } from "../src/qa-find.mjs";

test("topicGroups는 topics 순서를 따르고 질문 없는 주제를 뺀다", () => {
  const topics = [{ id: "a", title: "가" }, { id: "b", title: "나" }, { id: "c", title: "다" }];
  const qa = [{ id: "1", topic: "c" }, { id: "2", topic: "a" }, { id: "3", topic: "a" }];
  const groups = topicGroups(topics, qa);
  assert.deepEqual(groups.map((g) => g.topic.id), ["a", "c"]);
  assert.deepEqual(groups[0].items.map((q) => q.id), ["2", "3"]);
});

test("topicGroups는 visibleContent의 qa만 쓴다", () => {
  const visible = visibleContent(loadContent());
  const ids = new Set(visible.topics.map((t) => t.id));
  const groups = topicGroups(visible.topics, visible.qa);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  assert.equal(total, visible.qa.filter((q) => ids.has(q.topic)).length);
  assert.ok(total < loadContent().qa.length);
});

const QUERIES = JSON.parse(readFileSync(new URL("./fixtures/memo-queries.json", import.meta.url), "utf-8")).queries;

test("시험 질문 20개 가운데 15개 이상이 3개 안에 든다", () => {
  const content = loadContent();
  const missed = QUERIES.filter(({ query, expect }) => !findQa(query, content).some((r) => expect.includes(r.qa.id)));
  assert.equal(QUERIES.length, 20);
  assert.ok(QUERIES.length - missed.length >= 15, `맞힘 ${QUERIES.length - missed.length}/20. 못 맞힘: ${missed.map((m) => m.query).join(" / ")}`);
});

test("빈 글과 문장부호뿐인 글, 한 글자는 빈 목록", () => {
  const content = loadContent();
  for (const q of ["", "   ", "?!..", "약", null, undefined]) assert.deepEqual(findQa(q, content), [], String(q));
});

test("limit을 넘지 않는다", () => {
  const content = loadContent();
  assert.ok(findQa(QUERIES[0].query, content, { limit: 3 }).length <= 3);
  assert.ok(findQa(QUERIES[0].query, content, { limit: 1 }).length <= 1);
});

test("같은 뜻 낱말로 찾는다", () => {
  const content = {
    qa: [{ id: "x", topic: "health", q: "낙상 뒤 병원에 가야 하나요" }, { id: "y", topic: "cost", q: "비용은 얼마인가요" }],
    cards: [],
    topics: [{ id: "health", title: "증상과 약" }, { id: "cost", title: "비용과 지원" }],
    synonyms: [["넘어지", "낙상"]],
  };
  const found = findQa("넘어지셨는데 병원 가야 해요?", content);
  assert.equal(found[0]?.qa.id, "x");
});
