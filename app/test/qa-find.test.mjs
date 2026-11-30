import assert from "node:assert/strict";
import { test } from "node:test";
import { loadContent, visibleContent } from "../src/content.mjs";
import { topicGroups } from "../src/qa-find.mjs";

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
