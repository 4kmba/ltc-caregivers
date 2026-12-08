// 주제별 질문과 답(통합 스펙 9절). 이후 맡는 자리: 김영균.
// 주소: #/topics(주제 목록), #/topics/<주제 id>(그 주제의 질문). 모르는 주제 id면 주제 목록을 보여 준다.
// 두 사람이 확인한 질문만 나온다(서버가 내려 주는 content.qa). 답은 원문 그대로이고 AI를 부르지 않는다.
import { topicGroups } from "/src/qa-find.mjs";
import { MEDICAL_LINE, qaItem } from "/screens/qa-view.mjs";

export function render(root, ctx) {
  const groups = topicGroups(ctx.content.topics, ctx.content.qa);
  const group = groups.find((g) => g.topic.id === ctx.params.arg);
  if (group) renderTopic(root, ctx, group);
  else renderList(root, ctx, groups);
}

function head(ctx, backHref, backText, title) {
  const { el } = ctx;
  return el("header", { class: "page-head" }, el("a", { class: "back-link", href: backHref }, ctx.icon("back", 24), backText), el("h1", { class: "page-situation" }, title));
}

function renderList(root, ctx, groups) {
  const { el } = ctx;
  ctx.put(
    root,
    el(
      "article",
      { class: "page" },
      head(ctx, "#/", "처음 화면", "주제별 질문과 답"),
      el(
        "div",
        { class: "page-body" },
        groups.length
          ? el(
              "ul",
              { class: "past-list topic-list" },
              groups.map((g) =>
                el(
                  "li",
                  {},
                  el("a", { class: "past-row", href: `#/topics/${encodeURIComponent(g.topic.id)}` }, el("span", { class: "past-name" }, g.topic.title), el("span", { class: "topic-count" }, `질문 ${g.items.length}개`), ctx.icon("right", 20))
                )
              )
            )
          : el("p", { class: "page-meta" }, "지금은 보여 드릴 질문이 없어요. 공단 고객센터(1577‑1000)에 물어봐 주세요.")
      )
    )
  );
  ctx.settle();
}

function renderTopic(root, ctx, { topic, items }) {
  const { el } = ctx;
  ctx.put(
    root,
    el(
      "article",
      { class: "page" },
      head(ctx, "#/topics", "주제 목록", topic.title),
      el(
        "div",
        { class: "page-body" },
        topic.medical ? el("p", { class: "note" }, MEDICAL_LINE) : null,
        el("section", { class: "opened-card topic-qas" }, items.map((qa) => qaItem(ctx, qa))),
        el("p", { class: "page-meta" }, "제안 내용은 틀릴 수 있어요. 신청하기 전에 국민건강보험공단(1577‑1000)이나 제안에 나온 기관에 확인해 주세요.")
      )
    )
  );
  ctx.settle();
}
