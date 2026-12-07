// 데모 영상의 장면 목록. 장면마다 자막(caption), 내레이션 원고(narration), 화면 조작(run)을 함께 둔다.
// 시나리오: 혼자 사는 어머니(3등급, 치매, 방문요양)를 따로 사는 직장인 딸이 돌본다.
// 어머니가 넘어진 날 처음 수첩을 쓰고, 2주 뒤 다시 넘어져 입원하자 한 번 더 쓴다.
// 기준 문서: docs/superpowers/specs/2026-12-07-demo-video-design.md
//
// 장면 안의 조작은 그 장면 내레이션이 말하는 화면을 보여 준다. 다음 화면으로 넘어가는 버튼은
// 다음 장면의 첫 동작으로 둔다(녹화는 조작이 끝난 뒤 내레이션이 끝날 때까지 멈추므로).
//
// run(h)의 h는 record.mjs가 만드는 도구 모음이다.
//   tap(text)       보이는 글자가 같은(또는 그 글자로 시작하는) 버튼·링크·보기를 누르고 잠깐 쉰다. "css=..."면 그 선택자
//   type(text)      지금 커서가 있는 칸에 사람처럼 한 글자씩 친다
//   pause(ms)       그대로 멈춘다
//   scrollTo(text)  그 글자가 화면 가운데 오도록 부드럽게 내린다
//   waitFor(text)   그 글자가 화면에 나올 때까지 기다린다(AI 응답 등)
//   assertAbsent(text)  그 글자가 화면에 있으면 녹화를 멈춘다
//   narrate()       내레이션을 지금부터 시작한다(없으면 장면 시작부터). AI 답을 기다린 뒤에 쓴다

export const SCENES = [
  {
    id: "home",
    caption: "처음 쓰는 날",
    narration:
      "어젯밤 어머니가 화장실에서 넘어지셨어요. 진료는 받고 집에 오셨지만, 혼자 계실 낮 시간이 걱정입니다. 돌봄수첩을 엽니다.",
    async run(h) {
      await h.pause(3000);
    },
  },
  {
    id: "questions",
    caption: "상황 고르고 답하기",
    narration:
      "지금 일어난 일을 고르고, 등급과 지금 받는 돌봄, 가족 여건을 차례로 답합니다. 대부분 한 번씩 누르면 끝나고, 이름이나 연락처는 묻지 않아요. 마지막으로 가장 걱정되는 일을 한 줄 적습니다.",
    async run(h) {
      await h.tap("우리 상황에 맞는 제안 받기");
      await h.pause(1000);
      await h.tap("갑자기 넘어지셨어요");
      await h.tap("3등급");
      await h.tap("방문요양");
      await h.tap("다음");
      await h.tap("치매");
      await h.tap("다음");
      await h.tap("부축이 필요해요");
      await h.tap("가끔 엉뚱한 말씀을 하세요");
      await h.tap("다음");
      await h.tap("어르신과 따로 살아요");
      await h.tap("돌보는 가족이 일을 해요");
      await h.scrollTo("평일 낮에 곁에 있을 가족");
      await h.tap("없어요");
      await h.tap("보통이에요");
      await h.tap("다음");
      await h.tap("진료 받고 집에 오셨어요");
      await h.tap("바꾸고 싶어요");
      await h.tap("css=textarea");
      await h.type("혼자 계실 때 또 넘어지실까 봐 걱정돼요");
      await h.pause(800);
      await h.tap("다음");
      await h.waitFor("돌봄 방법 3가지");
    },
  },
  {
    id: "compare",
    caption: "돌봄 방법 비교",
    narration:
      "이 상황에서 고를 수 있는 돌봄 방법 세 가지가 좋은 점과 어려운 점으로 나란히 나옵니다. 평일 낮에 곁에 있을 가족이 없다는 답을 보고, 단기보호나 가족 교대가 맞을 수 있다고 짚어 줘요.",
    async run(h) {
      await h.pause(2500);
      await h.scrollTo("좋은 점");
      await h.pause(5000);
      await h.scrollTo("이 방법으로 제안 받기");
      await h.pause(1500);
    },
  },
  {
    id: "record",
    caption: "오늘 할 일과 연락할 곳",
    narration:
      "방법을 고르면 오늘 날짜로 기록이 생깁니다. 가장 먼저 살펴볼 제안과 그 이유, 전화할 곳과 근거 자료가 함께 나와요. 제안을 다 하지 않아도 괜찮아요. 필요한 것부터 하나씩 살펴보면 됩니다.",
    async run(h) {
      await h.tap("이 방법으로 제안 받기");
      await h.waitFor("가장 먼저 살펴볼 제안", 30000);
      await h.assertAbsent("AI 연결이 되지 않아");
      await h.narrate();
      await h.pause(6000);
      await h.tap("연락처와 근거 보기");
      await h.scrollTo("전화하기");
      await h.pause(3500);
    },
  },
  {
    id: "two-weeks",
    caption: "2주 뒤, 상황이 바뀌었을 때",
    narration:
      "2주 뒤, 어머니가 다시 넘어져 입원하셨어요. 이번에는 입원 상황을 고릅니다. 지난번에 적은 내용은 그대로 이어받아서, 바뀐 것만 확인하면 됩니다.",
    async run(h) {
      await h.tap("처음 화면");
      await h.pause(1200);
      await h.tap("우리 상황에 맞는 제안 받기");
      await h.tap("입원했거나 곧 퇴원해요");
      await h.pause(2500);
      await h.tap("지금도 맞아요");
      await h.tap("다음");
      await h.tap("다음");
      await h.tap("곧 퇴원해요");
      await h.tap("지금대로 괜찮아요");
      await h.tap("다음");
      await h.waitFor("돌봄 방법 3가지");
      await h.pause(1200);
    },
  },
  {
    id: "new-record",
    caption: "퇴원 뒤를 준비하는 새 제안",
    narration:
      "퇴원 뒤 집에서 방문요양을 바로 이어 쓰는 방법을 고르면, 퇴원 직후 쓸 서비스를 미리 예약하라는 제안이 맨 위에 나와요. 낙상 때 쓴 기록은 그대로 남아 있습니다.",
    async run(h) {
      await h.tap("이 방법으로 제안 받기");
      await h.waitFor("가장 먼저 살펴볼 제안", 30000);
      await h.assertAbsent("AI 연결이 되지 않아");
      await h.narrate();
      await h.pause(5000);
    },
  },
  {
    id: "share",
    caption: "가족과 나누기",
    narration:
      "정리된 내용은 카톡으로 복사해 형제에게 바로 보낼 수 있어요. 상황이 바뀔 때마다 수첩에 기록이 한 장씩 쌓입니다.",
    async run(h) {
      await h.scrollTo("카톡으로 보낼 글 복사");
      await h.tap("카톡으로 보낼 글 복사");
      await h.pause(2000);
      await h.tap("처음 화면");
      await h.pause(3000);
    },
  },
];
