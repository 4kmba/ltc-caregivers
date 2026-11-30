// 질문과 답 찾기. 주제별 화면과 메모의 "궁금한 것 묻기"가 쓴다.
// 브라우저에서도 돌아야 하므로 node: 모듈과 다른 파일을 가져오지 않는다. AI를 부르지 않는다.

// 주제마다 질문을 묶는다. topics 순서를 따르고, 질문이 없는 주제는 뺀다. 질문은 qa의 원래 순서.
export function topicGroups(topics, qa) {
  const list = Array.isArray(qa) ? qa : [];
  return (Array.isArray(topics) ? topics : [])
    .map((topic) => ({ topic, items: list.filter((q) => q?.topic === topic.id) }))
    .filter((g) => g.items.length > 0);
}
