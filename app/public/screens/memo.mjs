// 오늘 메모와 궁금한 것 묻기(spec-daily-note). 이후 맡는 자리: 김영균.
// 주소: #/memo/today(오늘 메모. 없으면 빈 칸), #/memo/<id>(저장한 메모. 지난 날짜도 고칠 수 있음).
// 적은 글과 질문은 이 휴대폰에만 저장하고 서버로 보내지 않는다. 질문 찾기는 브라우저에서 낱말 맞추기로 한다(AI 없음).
// 답은 두 사람이 확인한 질문의 원문만 보여 준다. 캐릭터 그림은 쓰지 않는다.
import { findQa } from "/src/qa-find.mjs";
import { qaItem } from "/screens/qa-view.mjs";

const NOT_FOUND = "적어 주신 말로는 맞는 답을 찾지 못했어요";
const SAVE_FAILED = "이 휴대폰에 저장하지 못했어요";

// "2026-11-30" → "11월 30일"
const dayTitle = (day) => {
  const [y, m, d] = String(day).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
};

export function render(root, ctx) {
  const { el, notebook } = ctx;
  const isToday = ctx.params.arg === "today";
  const memo = isToday ? notebook.memoOfDay(ctx.today()) : notebook.getPage(ctx.params.arg);
  if (!isToday && memo?.type !== "memo") return renderMissing(root, ctx);
  const key = isToday ? "today" : memo.id;
  // 저장하는 날: 화면을 열 때 메모가 있었으면 그 메모의 날짜(자정을 넘겨 저장해도 다음 날로 복사하지 않는다).
  // 빈 오늘 메모는 누르는 순간의 날짜에 새로 만든다.
  const dayOf = () => memo?.day ?? ctx.today();
  const draft = ctx.takeMemoDraft(key);

  const status = el("p", { class: "memo-status", role: "status" });
  const say = (text) => (status.textContent = text);
  const text = el("textarea", { id: "memo-text", rows: "5", placeholder: "예: 밤에 두 번 깨셨다. 주간보호 선생님이 식사를 잘 하셨다고 했다." });
  text.value = draft?.text ?? memo?.text ?? "";
  const query = el("input", { id: "memo-query", class: "text-input", type: "text", enterkeyhint: "search", autocomplete: "off", placeholder: "예: 보행기도 지원되나요?" });
  query.value = draft?.query ?? "";
  const results = el("div", { class: "memo-results", "aria-live": "polite" });

  // 응급 신호를 먼저 본다. 응급 화면으로 보냈으면 true(적던 글은 붙잡아 두었다가 돌아오면 다시 채운다).
  const emergency = () => ctx.checkMemoEmergency([text.value, query.value], { key, text: text.value, query: query.value });

  // 찾은 질문 묶음 하나: 물은 글과 질문들. 저장한 답이 화면에서 빠졌으면 저장한 글만 보여 준다.
  function askedBlock(entry) {
    const items = (entry.found ?? []).map((f) => {
      const live = ctx.qaOf(f.qaId);
      return qaItem(ctx, live ?? { id: f.qaId, q: f.q, a: f.a }, { savedText: f.a });
    });
    return el("section", { class: "memo-asked" }, el("h3", { class: "memo-query" }, entry.query), items.length ? items : notFound());
  }

  function notFound() {
    const ltc = ctx.sourceOf("ltc");
    return el(
      "div",
      { class: "memo-notfound" },
      el("p", {}, `${NOT_FOUND}.`),
      el("a", { class: "text-link", href: "#/topics" }, "주제별 질문과 답 보기"),
      ltc?.phone ? el("a", { class: "call", href: `tel:${ltc.phone.replace(/-/g, "")}` }, ctx.icon("phone", 18), `공단 ${ltc.phone} 전화하기`) : null
    );
  }

  // 이 화면에서 보여 줄 질문 기록. 가장 최근에 찾은 것은 위 results에, 나머지는 아래 목록에 최근 것부터 둔다.
  // 같은 질문 글로 다시 찾으면 예전 결과를 목록에서 빼서 한 번만 보이게 한다.
  let asked = Array.isArray(memo?.asked) ? [...memo.asked] : [];
  const askedList = el("div", { class: "memo-asked-list" });
  const drawAsked = (except = null) => ctx.fill(askedList, asked.filter((a) => a.query !== except).reverse().map(askedBlock));
  drawAsked();

  function search(event) {
    event.preventDefault();
    const q = query.value.trim();
    if (!q) return say("궁금한 것을 먼저 적어 주세요.");
    if (emergency()) return;
    const found = findQa(q, ctx.content).map(({ qa }) => ({ qaId: qa.id, q: qa.q, a: qa.a }));
    const entry = { query: q, found };
    asked = [...asked.filter((a) => a.query !== q), entry];
    ctx.fill(results, askedBlock(entry));
    drawAsked(q);
    if (!ctx.notebook.addMemoAsk(dayOf(), entry)) say(`${SAVE_FAILED}.`);
    else say(found.length ? `가까운 질문 ${found.length}개를 찾았어요.` : `${NOT_FOUND}.`);
  }

  function save() {
    if (emergency()) return;
    const id = ctx.notebook.saveMemo(dayOf(), { text: text.value });
    say(id ? "이 휴대폰에 저장했어요." : `${SAVE_FAILED}. 적으신 글은 이 화면에 그대로 있어요.`);
  }

  ctx.put(
    root,
    el(
      "article",
      { class: "page memo" },
      el(
        "header",
        { class: "page-head" },
        el("a", { class: "back-link", href: "#/" }, ctx.icon("back", 24), "처음 화면"),
        el("h1", { class: "page-situation" }, `${dayTitle(memo?.day ?? ctx.today())} 메모`)
      ),
      el(
        "div",
        { class: "page-body" },
        el("section", { class: "record-card" }, el("label", { class: "page-h2", for: "memo-text" }, "오늘 있었던 일"), text),
        el(
          "section",
          { class: "record-card" },
          el("label", { class: "page-h2", for: "memo-query" }, "궁금한 것 묻기"),
          el("form", { class: "memo-ask", onsubmit: search }, query, el("button", { class: "secondary memo-search", type: "submit" }, "찾아보기")),
          el("p", { class: "page-meta" }, "두 사람이 확인한 질문과 답 가운데 가까운 것을 찾아 드려요."),
          results,
          askedList
        ),
        status,
        el("button", { class: "primary", type: "button", onclick: save }, "저장하기"),
        el("p", { class: "page-meta" }, "메모는 이 휴대폰에만 저장돼요. 이름, 주소, 연락처는 적지 말아 주세요."),
        // 위급할 때 연락처를 보고 돌아와도 적던 글이 남도록 떠나기 전에 붙잡아 둔다.
        el("div", { class: "page-foot-row" }, el("a", { class: "help-link", href: "#/emergency", onclick: () => ctx.holdMemoDraft({ key, text: text.value, query: query.value }) }, ctx.icon("phone", 18), "위급할 때 연락처"))
      )
    )
  );
  ctx.settle({ help: false });
}

function renderMissing(root, ctx) {
  const { el } = ctx;
  ctx.put(root, el("section", { class: "sheet" }, el("h1", { class: "q-title" }, "이 메모를 찾지 못했어요"), el("p", { class: "q-lead" }, "지웠거나 다른 휴대폰에서 적은 메모일 수 있어요."), el("a", { class: "primary link-button", href: "#/" }, "처음 화면으로")));
  ctx.settle();
}
