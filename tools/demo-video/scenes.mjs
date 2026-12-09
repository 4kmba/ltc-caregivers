// 데모 영상의 장면 목록. 장면마다 장면 제목(caption), 내레이션 문장(lines), 화면 조작(run)을 함께 둔다.
// 시나리오: 혼자 사는 어머니(3등급, 치매, 방문요양)를 따로 사는 직장인 딸이 돌본다.
// 어머니가 넘어진 날 처음 수첩을 쓰고, 2주 뒤 다시 넘어져 입원하자 한 번 더 쓴다.
// 기준 문서: docs/superpowers/specs/2026-12-07-demo-video-design.md
//
// 내레이션은 문장마다 따로 합성하고, run 안에서 h.say("문장")를 부른 순간에 그 문장을 말하고
// 오른쪽에 자막으로 띄운다. 그래서 문장은 그 문장이 설명하는 조작 바로 앞에 둔다.
// h.say에 넘기는 글자는 lines의 문장과 같아야 하고, 장면 안의 모든 문장을 순서대로 한 번씩 불러야 한다.
//
// run(h)의 h는 record.mjs가 만드는 도구 모음이다.
//   say(text)       이 문장을 지금 말한다. 앞 문장이 아직 끝나지 않았으면 끝날 때까지 기다린 뒤 말하고,
//                   말이 시작되면 바로 돌아온다(말하는 동안 다음 조작이 이어진다)
//   waitSpoken()    지금 말하는 문장이 끝날 때까지 기다린다
//   tap(text)       보이는 글자가 같은(또는 그 글자로 시작하는) 버튼·링크·보기를 누르고 잠깐 쉰다. "css=..."면 그 선택자
//   type(text)      지금 커서가 있는 칸에 사람처럼 한 글자씩 친다
//   pause(ms)       그대로 멈춘다
//   scrollTo(text)  그 글자가 화면 가운데 오도록 부드럽게 내린다
//   waitFor(text)   그 글자가 화면에 나올 때까지 기다린다(AI 응답 등)
//   skipWait(text)  그 글자가 나올 때까지 기다리되, 기다리는 화면은 1.5초만 남기고 나머지는 영상에서 잘라 낸다
//   assertAbsent(text)  그 글자가 화면에 있으면 녹화를 멈춘다
//   spot(text, sel) 그 글자가 든 화면 영역에 노란 테두리를 두르고 나머지를 살짝 어둡게 한다. sel을 주면 그 글자에서
//                   가장 가까운 sel 요소(카드, 질문 묶음 등)를 가리킨다. 다음 spot까지, 또는 spot(null)까지 유지된다
//
// 문장이 설명하는 영역은 h.say 바로 뒤에서 h.spot으로 가리킨다. say는 그 문장이 시작될 때 돌아오므로,
// say 앞에 spot을 두면 앞 문장을 말하는 동안 틀이 먼저 옮겨 간다.
//
// 내레이션은 딸의 1인칭이다. 영상 오른쪽에 SPEAKER(화자 설정)를 띄운다.
// 화자 설정은 질문에 실제로 고른 답과 같아야 한다(따로 삶, 일함, 3등급, 치매, 방문요양).

export const SPEAKER = {
  me: "어머니와 따로 사는 딸, 회사에 다녀요",
  parent: ["장기요양 3등급", "치매", "평일 낮엔 혼자 계세요", "방문요양 받는 중"],
};

// talk: 발표용 무음판(DEMO_MODE=talk)에서 발표자가 그 장면 동안 육성으로 할 말. 영상에는 나오지 않고,
// 장면 길이를 이 말을 할 만큼 늘리는 데와 out/talk/script.md(발표자 대본)에 쓴다.
// 숫자는 docs/2026-10-25-survey-results.md(설문 17명), docs/interviews/2026-10-31-caregiver-aggregate.md(인터뷰 9명),
// docs/2026-10-24-kakao-chat-painpoints.md(오픈채팅방), docs/interviews/2026-12-07-usability-U1.md에서만 가져온다.

// 영상 끝에 붙는 마무리 화면. 음성 없이 ms만큼 보인다.
export const OUTRO = {
  phrase: "돌봄이 바뀌는 날, 돌봄수첩을 펴세요",
  sub: "상황을 고르고 몇 가지에 답하면, 오늘 할 일과 연락할 곳을 정리해 드려요",
  url: "carenote.onpod.ai",
  ms: 4000,
};

const Q = "fieldset.field"; // 질문 하나(제목과 보기)
const BLOCK = "section"; // 카드, 기록 화면의 묶음

export const SCENES = [
  {
    id: "home",
    caption: "처음 쓰는 날",
    talk: "보호자분들이 돌봄을 다시 고민한 건 주로 부모님이 넘어지시거나, 입원하시거나, 갑자기 나빠지셨을 때였습니다.",
    lines: ["어젯밤 어머니가 화장실에서 넘어지셨어요.", "혼자 계실 낮 시간이 걱정돼서 돌봄수첩을 열었어요."],
    async run(h) {
      await h.say("어젯밤 어머니가 화장실에서 넘어지셨어요.");
      await h.say("혼자 계실 낮 시간이 걱정돼서 돌봄수첩을 열었어요.");
      await h.spot("우리 상황에 맞는 제안 받기");
    },
  },
  {
    id: "questions",
    caption: "상황 고르고 답하기",
    talk: "그럴 때 보호자는 무엇을 물어봐야 할지부터 막막합니다. AI가 낯설고 못 믿겠다는 분도 적지 않았고요. 그래서 수첩이 먼저 묻고, 보호자는 해당하는 답을 누르기만 하면 되게 했습니다.",
    lines: [
      "먼저 지금 일어난 일을 골라요.",
      "뭘 물어봐야 할지 몰랐는데, 수첩이 필요한 걸 먼저 물어봐 줘요.",
      "어머니 상태와 우리 집 사정은 대부분 누르기만 하면 돼요.",
      "제일 걱정되는 일도 한 줄 적어요.",
    ],
    async run(h) {
      await h.say("먼저 지금 일어난 일을 골라요.");
      await h.tap("우리 상황에 맞는 제안 받기");
      await h.spot("갑자기 넘어지셨어요", ".choices");
      await h.pause(400);
      await h.tap("갑자기 넘어지셨어요");
      await h.say("뭘 물어봐야 할지 몰랐는데, 수첩이 필요한 걸 먼저 물어봐 줘요.");
      await h.spot("3등급", Q);
      await h.tap("3등급");
      await h.tap("다음");
      await h.tap("방문요양");
      await h.tap("다음");
      await h.tap("치매");
      await h.tap("다음");
      await h.tap("부축이 필요해요");
      await h.tap("가끔 엉뚱한 말씀을 하세요");
      await h.tap("다음");
      await h.say("어머니 상태와 우리 집 사정은 대부분 누르기만 하면 돼요.");
      await h.spot("어르신과 따로 살아요", Q);
      await h.tap("어르신과 따로 살아요");
      await h.tap("돌보는 가족이 일을 해요");
      await h.scrollTo("평일 낮에 곁에 있을 가족");
      await h.tap("없어요");
      await h.spot(null);
      await h.tap("보통이에요");
      await h.tap("다음");
      await h.tap("진료 받고 집에 오셨어요");
      await h.tap("다음");
      await h.tap("바꾸고 싶어요");
      await h.tap("다음");
      await h.say("제일 걱정되는 일도 한 줄 적어요.");
      await h.tap("css=textarea");
      await h.spot("css=textarea");
      await h.type("혼자 계실 때 또 넘어지실까 봐 걱정돼요");
      await h.waitSpoken();
      await h.spot(null);
      await h.tap("다음");
      await h.waitFor("돌봄 방법 3가지");
    },
  },
  {
    id: "compare",
    caption: "돌봄 방법 비교",
    talk: "보호자분들은 지금 쓸 수 있는 방법이 뭔지, 서로 뭐가 다른지 알기 어렵다고 하셨습니다. 그래서 방법을 나란히 보여 드리고, 결정은 보호자가 하시게 했습니다.",
    lines: [
      "우리 상황에서 고를 수 있는 돌봄 방법 세 가지가 나와요.",
      "평일 낮에 곁에 있을 가족이 없다고 했더니, 단기보호나 가족 교대를 먼저 짚어 줘요.",
    ],
    async run(h) {
      await h.say("우리 상황에서 고를 수 있는 돌봄 방법 세 가지가 나와요.");
      await h.spot("돌봄 방법 3가지");
      await h.say("평일 낮에 곁에 있을 가족이 없다고 했더니, 단기보호나 가족 교대를 먼저 짚어 줘요.");
      await h.spot("답하신 상황과 잘 맞을 수 있어요", ".method-top");
      await h.waitSpoken();
      await h.spot(null);
      await h.scrollTo("이 방법으로 제안 받기");
    },
  },
  {
    id: "record",
    caption: "오늘 할 일과 연락할 곳",
    talk: "방법을 고르면 오늘 무엇부터 할지가 궁금해집니다. 그래서 가장 먼저 할 일과 그 이유를 맨 위에 두고, 전화할 곳까지 바로 이어지게 했습니다. 어디에 연락해야 할지 다시 찾아 헤매지 않으시도록요.",
    lines: ["이 방법을 고르면, 가장 먼저 할 일과 그 이유가 나와요.", "전화할 곳도 바로 볼 수 있어요."],
    async run(h) {
      await h.spot("이 방법으로 제안 받기");
      await h.pause(500);
      await h.spot(null);
      await h.tap("이 방법으로 제안 받기");
      await h.skipWait("가장 먼저 살펴볼 제안");
      await h.assertAbsent("AI 연결이 되지 않아");
      await h.say("이 방법을 고르면, 가장 먼저 할 일과 그 이유가 나와요.");
      await h.spot("가장 먼저 살펴볼 제안", BLOCK);
      await h.say("전화할 곳도 바로 볼 수 있어요.");
      await h.spot(null);
      await h.tap("연락처와 근거 보기");
      await h.spot("전화하기");
    },
  },
  {
    id: "two-weeks",
    caption: "2주 뒤, 상황이 바뀌었을 때",
    // 앞 장면과 시간이 2주 떨어졌다는 걸 화면 전체를 덮는 카드로 먼저 보여 준다.
    interlude: { phrase: "2주 뒤", sub: "어머니가 다시 넘어져 입원하셨어요", ms: 2500 },
    talk: "돌봄은 한 번 정했다고 끝나지 않습니다. 어머니 상태가 바뀔 때마다 보호자는 처음부터 다시 고민해야 합니다. 그래서 수첩이 지난번 답을 기억해 두고, 달라진 것만 고치면 되게 했습니다.",
    lines: [
      "2주 뒤, 어머니가 다시 넘어져 입원하셨어요.",
      "지난번에 답한 내용이 그대로 채워져 있어서, 다시 적지 않아도 돼요.",
      "곧 퇴원하신다고 고르면, 바뀐 상황에 맞는 방법이 다시 나와요.",
    ],
    async run(h) {
      // 카드가 걷히면 처음 화면에서 이야기를 다시 시작한다. 지난 기록 화면 위로 새 사건을 말하지 않게 한다.
      await h.spot(null);
      await h.tap("처음 화면");
      await h.say("2주 뒤, 어머니가 다시 넘어져 입원하셨어요.");
      await h.waitSpoken();
      await h.tap("우리 상황에 맞는 제안 받기");
      await h.spot("입원했거나 곧 퇴원해요", "button");
      await h.pause(500);
      await h.tap("입원했거나 곧 퇴원해요");
      await h.say("지난번에 답한 내용이 그대로 채워져 있어서, 다시 적지 않아도 돼요.");
      await h.spot("지난번에 적은 내용이에요", ".q-body");
      await h.waitSpoken();
      await h.pause(1000);
      await h.spot(null);
      await h.tap("지금도 맞아요");
      await h.tap("다음");
      await h.tap("다음");
      await h.say("곧 퇴원하신다고 고르면, 바뀐 상황에 맞는 방법이 다시 나와요.");
      await h.spot("곧 퇴원해요", Q);
      await h.tap("곧 퇴원해요");
      await h.spot(null);
      await h.tap("다음");
      await h.tap("지금대로 괜찮아요");
      await h.tap("다음");
      await h.tap("다음");
      await h.waitFor("돌봄 방법 3가지");
    },
  },
  {
    id: "new-record",
    caption: "퇴원 뒤를 준비하는 새 제안",
    talk: "보호자 모임에서 가장 많이 나온 질문은 이제 다음엔 뭘 해야 하느냐였습니다. 그래서 퇴원을 앞둔 지금 미리 챙길 일을 맨 위에 보여 드립니다.",
    lines: ["퇴원 뒤 방문요양을 바로 이어 쓰는 방법을 골랐어요.", "퇴원 직후 쓸 서비스를 미리 예약하라는 제안이 맨 위에 나와요."],
    async run(h) {
      await h.say("퇴원 뒤 방문요양을 바로 이어 쓰는 방법을 골랐어요.");
      await h.spot("이 방법으로 제안 받기", ".method");
      await h.waitSpoken();
      await h.spot(null);
      await h.tap("이 방법으로 제안 받기");
      await h.skipWait("가장 먼저 살펴볼 제안");
      await h.assertAbsent("AI 연결이 되지 않아");
      await h.say("퇴원 직후 쓸 서비스를 미리 예약하라는 제안이 맨 위에 나와요.");
      await h.spot("가장 먼저 살펴볼 제안", BLOCK);
    },
  },
  {
    id: "share",
    caption: "가족과 나누기",
    talk: "가족끼리 역할을 나누는 게 가장 어려웠다는 분도 많았습니다. 혼자 떠안지 않도록, 카톡으로 가족에게 바로 보낼 수 있게 했습니다.",
    lines: ["정리된 내용은 카톡으로 복사해 가족에게 바로 보내요."],
    async run(h) {
      await h.spot(null);
      await h.scrollTo("카톡으로 보낼 글 복사");
      await h.say("정리된 내용은 카톡으로 복사해 가족에게 바로 보내요.");
      await h.spot("카톡으로 보낼 글 복사");
      await h.tap("카톡으로 보낼 글 복사");
    },
  },
];

// 음성 합성과 녹화가 쓰는 문장 목록. id는 "<장면>-<문장 번호>"이고 음성 파일 이름이 된다.
export function narrationLines(scenes) {
  return scenes.flatMap((s) => s.lines.map((narration, k) => ({ id: `${s.id}-${k}`, narration, scene: s.id })));
}
