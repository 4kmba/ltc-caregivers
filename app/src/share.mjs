// 카톡으로 보낼 글 만들기(통합 스펙 3절 12번). 기록 하나를 붙여 넣기 좋은 글로 바꾼다.
// 브라우저에서도 돌아야 하므로 node: 모듈과 다른 파일을 가져오지 않는다.
// 화면에 나오는 내용(content)만 쓰고, 링크 주소는 넣지 않는다. 어디로 보낼지는 보호자가 정한다.

const CONFIRM_LINE = "제안 내용은 틀릴 수 있어요. 신청하기 전에 국민건강보험공단(1577-1000)이나 제안에 나온 기관에 확인해 주세요.";

export function shareText(page, content, { dateText = "" } = {}) {
  const lines = [`[돌봄수첩] ${[dateText, page?.situationTitle].filter(Boolean).join(" ")}`];
  const summary = typeof page?.summary === "string" ? page.summary.trim() : "";
  if (summary) lines.push("", "오늘 적은 내용", summary);
  if (page?.compare) lines.push("", `고른 돌봄 방법: ${page.methodTitle ?? "아직 정하지 않았어요"}`);

  // 가장 먼저 살펴볼 제안은 기록 화면과 같이 지금 보이는 제안 가운데 첫 번째. 하나도 없으면 그 줄과 연락할 곳을 생략한다.
  const cards = content?.cards ?? [];
  const card = (Array.isArray(page?.items) ? page.items : []).map((it) => cards.find((c) => c.id === it?.card_id)).find(Boolean);
  if (card) {
    lines.push("", `가장 먼저 살펴볼 제안: ${card.title}`);
    const contacts = (card.contact_ids ?? [])
      .map((id) => (content.sources ?? []).find((s) => s.id === id))
      .filter((s) => s?.phone);
    if (contacts.length) lines.push("연락할 곳", ...contacts.map((s) => `- ${s.name} ${s.phone}`));
  }

  lines.push("", CONFIRM_LINE);
  return lines.join("\n");
}
