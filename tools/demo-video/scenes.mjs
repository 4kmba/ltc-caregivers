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
//   assertAbsent(text)  그 글자가 화면에 있으면 녹화를 멈춘다

export const SCENES = [
  {
    id: "home",
    caption: "처음 쓰는 날",
    lines: [
      "어젯밤 어머니가 화장실에서 넘어지셨어요.",
      "진료는 받고 집에 오셨지만, 혼자 계실 낮 시간이 걱정입니다.",
      "그래서 돌봄수첩을 엽니다.",
    ],
    async run(h) {
      await h.say("어젯밤 어머니가 화장실에서 넘어지셨어요.");
      await h.say("진료는 받고 집에 오셨지만, 혼자 계실 낮 시간이 걱정입니다.");
      await h.say("그래서 돌봄수첩을 엽니다.");
    },
  },
  {
    id: "questions",
    caption: "상황 고르고 답하기",
    lines: [
      "먼저 지금 일어난 일을 고릅니다.",
      "등급과 지금 받는 돌봄, 어르신 상태를 차례로 답해요.",
      "가족 여건도 묻는데, 대부분 한 번씩 누르면 끝나요.",
      "이름이나 연락처는 묻지 않아요.",
      "진료를 받았는지, 지금 돌봄을 바꾸고 싶은지도 고르고,",
      "마지막으로 가장 걱정되는 일을 한 줄 적습니다.",
    ],
    async run(h) {
      await h.say("먼저 지금 일어난 일을 고릅니다.");
      await h.tap("우리 상황에 맞는 제안 받기");
      await h.pause(600);
      await h.tap("갑자기 넘어지셨어요");
      await h.say("등급과 지금 받는 돌봄, 어르신 상태를 차례로 답해요.");
      await h.tap("3등급");
      await h.tap("방문요양");
      await h.tap("다음");
      await h.tap("치매");
      await h.tap("다음");
      await h.tap("부축이 필요해요");
      await h.tap("가끔 엉뚱한 말씀을 하세요");
      await h.tap("다음");
      await h.say("가족 여건도 묻는데, 대부분 한 번씩 누르면 끝나요.");
      await h.tap("어르신과 따로 살아요");
      await h.tap("돌보는 가족이 일을 해요");
      await h.scrollTo("평일 낮에 곁에 있을 가족");
      await h.tap("없어요");
      await h.say("이름이나 연락처는 묻지 않아요.");
      await h.tap("보통이에요");
      await h.tap("다음");
      await h.say("진료를 받았는지, 지금 돌봄을 바꾸고 싶은지도 고르고,");
      await h.tap("진료 받고 집에 오셨어요");
      await h.tap("바꾸고 싶어요");
      await h.say("마지막으로 가장 걱정되는 일을 한 줄 적습니다.");
      await h.tap("css=textarea");
      await h.type("혼자 계실 때 또 넘어지실까 봐 걱정돼요");
      await h.waitSpoken();
      await h.pause(500);
      await h.tap("다음");
      await h.waitFor("돌봄 방법 3가지");
    },
  },
  {
    id: "compare",
    caption: "돌봄 방법 비교",
    lines: [
      "이 상황에서 고를 수 있는 돌봄 방법 세 가지가 나옵니다.",
      "평일 낮에 곁에 있을 가족이 없다는 답을 보고,",
      "단기보호나 가족 교대가 맞을 수 있다고 짚어 줘요.",
      "방법마다 좋은 점과 어려운 점을 나란히 볼 수 있어요.",
    ],
    async run(h) {
      await h.say("이 상황에서 고를 수 있는 돌봄 방법 세 가지가 나옵니다.");
      await h.say("평일 낮에 곁에 있을 가족이 없다는 답을 보고,");
      await h.say("단기보호나 가족 교대가 맞을 수 있다고 짚어 줘요.");
      await h.say("방법마다 좋은 점과 어려운 점을 나란히 볼 수 있어요.");
      await h.scrollTo("좋은 점");
      await h.waitSpoken();
      await h.pause(1500);
      await h.scrollTo("이 방법으로 제안 받기");
    },
  },
  {
    id: "record",
    caption: "오늘 할 일과 연락할 곳",
    lines: [
      "방법을 고르면 오늘 날짜로 기록이 생깁니다.",
      "가장 먼저 살펴볼 제안과, 왜 지금 해야 하는지 이유가 함께 나와요.",
      "제안을 다 하지 않아도 괜찮아요. 필요한 것부터 살펴보면 됩니다.",
      "전화할 곳과 근거 자료도 바로 볼 수 있어요.",
    ],
    async run(h) {
      await h.say("방법을 고르면 오늘 날짜로 기록이 생깁니다.");
      await h.tap("이 방법으로 제안 받기");
      await h.waitFor("가장 먼저 살펴볼 제안", 30000);
      await h.assertAbsent("AI 연결이 되지 않아");
      await h.say("가장 먼저 살펴볼 제안과, 왜 지금 해야 하는지 이유가 함께 나와요.");
      await h.say("제안을 다 하지 않아도 괜찮아요. 필요한 것부터 살펴보면 됩니다.");
      await h.say("전화할 곳과 근거 자료도 바로 볼 수 있어요.");
      await h.tap("연락처와 근거 보기");
      await h.scrollTo("전화하기");
    },
  },
  {
    id: "two-weeks",
    caption: "2주 뒤, 상황이 바뀌었을 때",
    lines: [
      "2주 뒤, 어머니가 다시 넘어져 입원하셨어요.",
      "이번에는 입원 상황을 고릅니다.",
      "지난번에 적은 내용은 그대로 이어받아서, 바뀐 것만 확인하면 돼요.",
      "곧 퇴원한다고 고르면, 바뀐 상황에 맞는 방법이 다시 나옵니다.",
    ],
    async run(h) {
      await h.say("2주 뒤, 어머니가 다시 넘어져 입원하셨어요.");
      await h.tap("처음 화면");
      await h.say("이번에는 입원 상황을 고릅니다.");
      await h.tap("우리 상황에 맞는 제안 받기");
      await h.tap("입원했거나 곧 퇴원해요");
      await h.say("지난번에 적은 내용은 그대로 이어받아서, 바뀐 것만 확인하면 돼요.");
      await h.pause(1500);
      await h.tap("지금도 맞아요");
      await h.tap("다음");
      await h.tap("다음");
      await h.say("곧 퇴원한다고 고르면, 바뀐 상황에 맞는 방법이 다시 나옵니다.");
      await h.tap("곧 퇴원해요");
      await h.tap("지금대로 괜찮아요");
      await h.tap("다음");
      await h.waitFor("돌봄 방법 3가지");
    },
  },
  {
    id: "new-record",
    caption: "퇴원 뒤를 준비하는 새 제안",
    lines: [
      "퇴원 뒤 집에서 방문요양을 바로 이어 쓰는 방법을 골라 볼게요.",
      "퇴원 직후 쓸 서비스를 미리 예약하라는 제안이 맨 위에 나와요.",
      "낙상 때 쓴 기록도 그대로 남아 있습니다.",
    ],
    async run(h) {
      await h.say("퇴원 뒤 집에서 방문요양을 바로 이어 쓰는 방법을 골라 볼게요.");
      await h.waitSpoken();
      await h.tap("이 방법으로 제안 받기");
      await h.waitFor("가장 먼저 살펴볼 제안", 30000);
      await h.assertAbsent("AI 연결이 되지 않아");
      await h.say("퇴원 직후 쓸 서비스를 미리 예약하라는 제안이 맨 위에 나와요.");
      await h.say("낙상 때 쓴 기록도 그대로 남아 있습니다.");
    },
  },
  {
    id: "share",
    caption: "가족과 나누기",
    lines: [
      "정리된 내용은 카톡으로 복사해 형제에게 바로 보낼 수 있어요.",
      "상황이 바뀔 때마다 수첩에 기록이 한 장씩 쌓입니다.",
    ],
    async run(h) {
      await h.say("정리된 내용은 카톡으로 복사해 형제에게 바로 보낼 수 있어요.");
      await h.scrollTo("카톡으로 보낼 글 복사");
      await h.tap("카톡으로 보낼 글 복사");
      await h.say("상황이 바뀔 때마다 수첩에 기록이 한 장씩 쌓입니다.");
      await h.tap("처음 화면");
    },
  },
];

// 음성 합성과 녹화가 쓰는 문장 목록. id는 "<장면>-<문장 번호>"이고 음성 파일 이름이 된다.
export function narrationLines(scenes) {
  return scenes.flatMap((s) => s.lines.map((narration, k) => ({ id: `${s.id}-${k}`, narration, scene: s.id })));
}
