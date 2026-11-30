// 질문 한 줄과 펼침 칸. 주제별 화면과 메모 화면이 함께 쓴다.
// 답은 qa.json의 원문(또는 그때 저장해 둔 글)만 보여 주고 AI를 부르지 않는다.
// 기록 화면의 질문은 AI가 풀어 쓴 답을 저장해야 해서 page.mjs가 따로 그린다.

export const MEDICAL_LINE = "아래 내용은 참고용이에요. 정확한 판단은 의료진과 상담해 주세요.";

// 자료 번호 목록을 출처 링크로 바꾼다. 화면에 없는 자료(검수 전이라 빠진 것)는 건너뛰고, 남는 게 없으면 null.
export function sourceList(ctx, ids) {
  const { el } = ctx;
  const found = (ids ?? []).map(ctx.sourceOf).filter(Boolean);
  if (!found.length) return null;
  return el(
    "ul",
    { class: "sources" },
    found.map((s) => el("li", {}, s.url ? el("a", { class: "text-link", href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.name) : s.name, s.org ? ` (${s.org})` : ""))
  );
}

// qa는 { id, q, a, medical?, source_ids? }. savedText가 있으면 원문 대신 그 글을 보여 준다.
export function qaItem(ctx, qa, { savedText = null } = {}) {
  const { el } = ctx;
  const slot = el("div", { class: "answer-slot", "aria-live": "polite" });
  const btn = el("button", { class: "ask", type: "button", "aria-expanded": "false" }, el("span", {}, qa.q), ctx.icon("down", 18));
  btn.addEventListener("click", () => {
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    if (!open) return ctx.fill(slot);
    ctx.fill(
      slot,
      el(
        "div",
        { class: "answer" },
        qa.medical ? el("p", { class: "note" }, MEDICAL_LINE) : null,
        el("p", { class: "answer-text" }, savedText ?? qa.a),
        sourceList(ctx, qa.source_ids)
      )
    );
  });
  return [btn, slot];
}
