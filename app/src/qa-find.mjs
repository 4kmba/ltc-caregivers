// 질문과 답 찾기. 주제별 화면과 메모의 "궁금한 것 묻기"가 쓴다.
// 브라우저에서도 돌아야 하므로 node: 모듈과 다른 파일을 가져오지 않는다. AI를 부르지 않는다.

// 주제마다 질문을 묶는다. topics 순서를 따르고, 질문이 없는 주제는 뺀다. 질문은 qa의 원래 순서.
export function topicGroups(topics, qa) {
  const list = Array.isArray(qa) ? qa : [];
  return (Array.isArray(topics) ? topics : [])
    .map((topic) => ({ topic, items: list.filter((q) => q?.topic === topic.id) }))
    .filter((g) => g.items.length > 0);
}

// ---- 낱말 맞추기 (메모의 "궁금한 것 묻기") ----
// 띄어쓰기와 문장부호를 지운 뒤 두 글자 조각(바이그램)이 얼마나 겹치는지로 점수를 매긴다.
// 질문 글에 같은 뜻 낱말 묶음의 낱말이 있으면 그 묶음의 낱말을 모두 덧붙여 찾는다.
// 무게와 기준 점수는 시험 질문(test/fixtures/memo-queries.json)으로 정했다. 시험 질문은 고치지 않는다.
const WEIGHT = { q: 3, card: 2, topic: 1 };
const MIN_SCORE = 6;

const squash = (text) => (typeof text === "string" ? text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") : "");

function bigrams(text) {
  const s = squash(text);
  const out = new Set();
  for (let i = 0; i + 1 < s.length; i++) out.add(s.slice(i, i + 2));
  return out;
}

function overlap(a, b) {
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n;
}

function expand(query, synonyms) {
  const s = squash(query);
  const extra = (Array.isArray(synonyms) ? synonyms : []).filter((g) => Array.isArray(g) && g.some((w) => s.includes(squash(w)))).flat();
  return [query, ...extra].join(" ");
}

// 점수 높은 순으로 limit개까지. 같은 점수면 qa의 원래 순서. 기준 점수를 넘는 것만.
export function findQa(query, content, { limit = 3 } = {}) {
  if (squash(query).length < 2) return [];
  const words = bigrams(expand(query, content?.synonyms));
  const cardTitle = new Map((content?.cards ?? []).map((c) => [c.id, c.title]));
  const topicTitle = new Map((content?.topics ?? []).map((t) => [t.id, t.title]));
  return (content?.qa ?? [])
    .map((qa, i) => ({
      qa,
      i,
      score:
        WEIGHT.q * overlap(words, bigrams(qa.q)) +
        WEIGHT.card * overlap(words, bigrams(cardTitle.get(qa.card_id))) +
        WEIGHT.topic * overlap(words, bigrams(topicTitle.get(qa.topic))),
    }))
    .filter((r) => r.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map(({ qa, score }) => ({ qa, score }));
}
