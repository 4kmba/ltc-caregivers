# 오늘 메모와 사용자 테스트 배포 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 인터뷰이에게 onpod 링크를 드려 사용성 설문을 받을 수 있도록, 주제별 질문과 답 화면, 오늘 메모와 묻기, 카톡 글 복사, 상황이 바뀌었어요, 설문 링크를 넣고 확인된 내용만 보이게 다시 배포한다.

**Architecture:** 판단은 지금처럼 `src/`의 순수 모듈이 하고, 브라우저가 서버 허용 목록(`BROWSER_MODULES`)으로 받아 쓴다. 새 순수 모듈은 `src/qa-find.mjs`(주제 묶기, 낱말 맞추기)와 `src/share.mjs`(카톡 글)이다. 메모는 `src/notebook.mjs`의 같은 저장소에 `type: "memo"`로 넣는다. 화면은 `public/screens/`에 `topics.mjs`, `memo.mjs`, 공통 질문 펼침 `qa-view.mjs`를 더하고 `public/app.js`의 `route`에 잇는다. 메모와 질문 글은 서버로 보내지 않으므로 `SEND` 표는 바꾸지 않는다.

**Tech Stack:** Node 22.9 이상, `node:test`, 브라우저 ES 모듈(빌드 없음), 외부 패키지 추가 없음.

**Spec:** `docs/specs/spec-daily-note.md` (주제별 화면, 카톡 복사, 상황이 바뀌었어요는 `docs/specs/spec-integrated-care-plan.md` 3절 11·12번과 9절)

## Global Constraints

- 코드 주석, 커밋 메시지, PR 제목과 본문은 한국어. 커밋과 PR에 AI 공동 저자 표기를 넣지 않는다(CLAUDE.md).
- `main`에 직접 커밋하지 않는다. PR마다 `yeongkyunkr-dot/<주제>` 브랜치를 새로 만들고, `git add`는 파일을 지정한다.
- 파일 입출력 `encoding="utf-8"`. JSON은 한글을 그대로 쓴다.
- 새 의존성 없음. CSP(`src/server/handler.mjs`의 `CSP`)는 바꾸지 않는다.
- 메모 글과 질문 글은 `api()`로 보내지 않는다. `SEND` 표에 새 칸을 더하지 않는다.
- 답은 `content.qa`의 `a` 원문만 보여 준다. 주제별 화면과 메모에서는 `answer` AI 자리를 부르지 않는다.
- 화면 문구는 `docs/ux-writing.md` 용어표를 따른다: 상황 질문의 결과는 "기록", 새 것은 "메모", 할 일 카드는 "제안", 응급 링크는 "위급할 때 연락처".
- 정해진 문구: 첫 화면 버튼 "오늘 있었던 일 적기", 메모 칸 제목 "오늘 있었던 일", "궁금한 것 묻기", 버튼 "저장하기", "찾아보기", 못 찾음 "적어 주신 말로는 맞는 답을 찾지 못했어요", 저장 실패 "이 휴대폰에 저장하지 못했어요", 카톡 버튼 "카톡으로 보낼 글 복사", 다시 받기 버튼 "상황이 바뀌었어요", 설문 링크 "써 보신 의견 남기기".
- 마크다운에 반각 물결표를 범위로 쓰지 않는다(`～` 사용).
- 각 작업이 끝나면 `cd app && npm test`가 통과해야 한다.

## Review Focus

1. **자정 근처의 메모 날짜.** 11/30 23:59에 연 화면에서 12/1 00:01에 저장하면 12/1 메모가 된다(스펙: 저장하는 순간의 날짜). → 작업 4 `todayKey` 테스트.
2. **메모가 가장 최근일 때 기본 정보 채우기.** 메모를 마지막으로 저장한 뒤 "제안 받기"를 시작해도 지난 기록의 기본 정보가 채워져야 한다. → 작업 4 `lastAnswers` 테스트.
3. **빈 글, 띄어쓰기·문장부호뿐인 글, 한 글자.** 찾아보기가 멈추거나 아무 질문이나 띄우지 않고 못 찾음으로 간다. → 작업 3 테스트.
4. **사생활 모드에서 메모 저장.** `saveMemo`가 `null`을 돌려주고 화면은 적은 글을 지우지 않는다. → 작업 4 테스트(던지는 저장소).
5. **검수가 풀려 화면에서 빠진 제안이 첫 제안인 기록.** 카톡 글 만들기가 멈추지 않고, 남은 정보로 글을 만든다. → 작업 6 테스트.

---

## PR 나누기

| PR | 작업 | 브랜치 |
|---|---|---|
| 0 | 스펙과 이 계획 | `yeongkyunkr-dot/spec-daily-note` |
| 1 | 작업 1 | `yeongkyunkr-dot/topics-screen` |
| 2 | 작업 2～5 | `yeongkyunkr-dot/daily-memo` |
| 3 | 작업 6 | `yeongkyunkr-dot/share-text` |
| 4 | 작업 7 | `yeongkyunkr-dot/retake` |
| 5 | 작업 8 | `yeongkyunkr-dot/survey-link` |

앞 PR이 머지되지 않았으면 앞 브랜치에서 새 브랜치를 따고, PR 본문 첫 줄에 "#<앞 PR> 위에 쌓은 PR"이라고 적는다. 각 PR은 사용자(김영균)가 squash merge한다.

---

### Task 1: 주제별 질문과 답 화면

**Files:**
- Create: `app/src/qa-find.mjs`
- Create: `app/public/screens/qa-view.mjs`
- Create: `app/public/screens/topics.mjs`
- Create: `app/test/qa-find.test.mjs`
- Modify: `app/src/server/handler.mjs:36` (`BROWSER_MODULES`에 `"qa-find.mjs"`)
- Modify: `app/public/app.js` (`route`에 `topics`, 주석의 주소 목록)
- Modify: `app/public/screens/cover.mjs` (아래쪽에 "주제별로 질문 찾아보기" 글 링크, `#/topics`)
- Modify: `app/public/style.css` (필요한 만큼)

**Interfaces:**
- Produces: `topicGroups(topics, qa) -> [{ topic: {id,title,medical?}, items: qa[] }]` — `topics` 순서대로, 질문이 하나도 없는 주제는 뺀다. `items`는 `qa`의 원래 순서.
- Produces: `qaItem(ctx, qa, { savedText = null } = {}) -> Node[]` (`qa-view.mjs`) — 질문 줄 버튼과 펼침 칸. 펼치면 `savedText ?? qa.a`, `qa.medical`이면 의료 고정 문구, `qa.source_ids` 출처. 출처가 하나도 없으면 출처 목록을 생략. AI를 부르지 않는다.
- Produces: `MEDICAL_LINE` (`qa-view.mjs`에서 export. `page.mjs`의 같은 문구는 이것을 가져다 쓰게 바꾼다)
- 주소: `#/topics`(주제 목록, 주제마다 질문 수), `#/topics/<주제 id>`(그 주제의 질문). 모르는 주제 id면 주제 목록을 보여 준다. 의료 주제(`medical: true`)는 목록 위에 `MEDICAL_LINE`.

- [ ] **Step 1: 실패하는 테스트 쓰기** — `test/qa-find.test.mjs`
  - `topicGroups는 topics 순서를 따르고 질문 없는 주제를 뺀다`: topics `[a,b,c]`, qa 토픽 `c,a,a` → 결과 id `["a","c"]`, a의 items 길이 2.
  - `topicGroups는 visibleContent의 qa만 쓴다`: `visibleContent(loadContent())`로 만든 결과의 items 합계가 `visible.qa` 가운데 topic이 topics에 있는 수와 같다.
- [ ] **Step 2: 실패 확인** — `cd app && node --test test/qa-find.test.mjs` → FAIL (모듈 없음)
- [ ] **Step 3: `topicGroups` 구현** (`src/qa-find.mjs`, node: 모듈을 가져오지 않는다)
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS
- [ ] **Step 5: 화면 만들기** — `qa-view.mjs`, `topics.mjs`, `route`, 첫 화면 링크. `page.mjs`의 `askButton`은 AI 답 저장 때문에 그대로 두고 `MEDICAL_LINE`만 가져다 쓴다.
- [ ] **Step 6: 화면 확인** — `SHOW_UNVERIFIED` 없이 서버를 띄우고 `#/topics`에서 주제 5개 이하가 보이는지, 의료 주제에 고정 문구, 질문을 누르면 답 원문과 출처가 펼쳐지는지, 네트워크 기록에 `/api/task/` 요청이 없는지 본다.
- [ ] **Step 7: `npm test` 통과 후 커밋과 PR 1**

### Task 2: 시험 질문 20개 확정 (사람 확인 필요)

**Files:**
- Create: `app/test/fixtures/memo-queries.json`

**Interfaces:**
- Produces: `{ "note": "...", "queries": [{ "query": "보호자가 쓸 법한 질문", "expect": ["qa id", ...], "from": "근거 문서 경로" }] }` 20개. `expect`는 `qa.json` 전체의 id. 하나라도 3개 안에 나오면 맞은 것으로 본다.

- [ ] **Step 1: 초안 쓰기** — `docs/interviews/2026-10-*.md`(저장소에 있는 요약만, `raw/`는 읽지 않는다)와 `docs/2026-10-24-kakao-chat-painpoints.md`의 표현으로 20개를 쓴다. 다섯 주제가 고르게 들어가게 하고, 자료 말과 다른 표현(예: "넘어지셨는데", "기저귀")을 6개 이상 넣는다. 실명과 사적인 사정은 넣지 않는다.
- [ ] **Step 2: 멈추고 김영균에게 확인받기** — 질문과 기대 번호 표를 보여 주고 승인을 받는다. 승인 전에는 작업 3을 시작하지 않는다. 승인 뒤에는 이 파일을 고치지 않는다.
- [ ] **Step 3: 커밋** (브랜치 `daily-memo`)

### Task 3: 낱말 맞추기

**Files:**
- Modify: `app/src/qa-find.mjs`
- Create: `app/content/synonyms.json`
- Modify: `app/src/content.mjs` (`loadContent`가 `synonyms`를 읽고, `validateContent`가 모양을 점검. `visibleContent`는 그대로 넘긴다)
- Modify: `app/scripts/check-content.mjs` (시험 질문 표 하나 더)
- Modify: `app/README.md` 내용 파일 표에 `synonyms.json` 한 줄
- Test: `app/test/qa-find.test.mjs`, `app/test/content.test.mjs`

**Interfaces:**
- Consumes: `test/fixtures/memo-queries.json` (작업 2)
- Produces: `findQa(query: string, content: { qa, cards, topics, synonyms }, { limit = 3 } = {}) -> [{ qa, score }]` — 점수 높은 순, 같으면 `qa` 순서. 기준 점수를 넘는 것만.
- Produces: `content.synonyms` = `[[낱말, ...], ...]`. 파일 모양은 `{ "note": "...", "groups": [["넘어지", "낙상"], ...] }`.

- [ ] **Step 1: 실패하는 테스트 쓰기**
  - `시험 질문 20개 가운데 15개 이상이 3개 안에 든다`: `loadContent()` 전체로 돌리고, 못 맞힌 질문을 실패 메시지에 적는다.
  - `빈 글과 문장부호뿐인 글, 한 글자는 빈 목록`: `""`, `"   "`, `"?!.."`, `"약"` → `[]`.
  - `limit을 넘지 않는다`: 아무 시험 질문 하나로 `limit: 3` → 길이 3 이하.
  - `같은 뜻 낱말로 찾는다`: 가짜 content(qa 한 개 "낙상 뒤 병원에 가야 하나요", synonyms `[["넘어지","낙상"]]`)에서 "넘어지셨는데 병원 가야 해요?" → 그 qa가 1등.
  - `content.test.mjs`: `synonyms`의 그룹이 글자 두 개 이상인 문자열 2개 이상으로 된 배열이 아니면 `validateContent`가 오류 줄을 낸다.
- [ ] **Step 2: 실패 확인** — `cd app && node --test test/qa-find.test.mjs test/content.test.mjs` → FAIL
- [ ] **Step 3: `findQa` 구현** — 띄어쓰기와 문장부호를 지우고, 질문 글에 같은 뜻 그룹의 낱말이 있으면 그 그룹의 낱말을 모두 덧붙인 뒤 두 글자 조각(바이그램) 집합을 만든다. 점수 = 질문 글과 겹친 조각 수 × 3 + 제안 제목(`qa.card_id`의 카드) × 2 + 주제 이름 × 1. 기준 점수와 무게는 시험 질문으로 정하되 시험 질문은 고치지 않는다. 15개에 못 미치면 `synonyms.json`에 그룹을 더한다.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS
- [ ] **Step 5: 점검 표** — `check-content.mjs`에 "시험 질문: 기대 답이 화면에 나오는 것 n / 20, 그 가운데 찾은 것 m"을 더한다(`visibleContent` 기준). 출력 확인: `npm run check:content`
- [ ] **Step 6: 커밋**

### Task 4: 수첩 저장소에 메모 넣기

**Files:**
- Modify: `app/src/notebook.mjs`
- Test: `app/test/notebook.test.mjs`

**Interfaces:**
- Produces: `todayKey(t: number) -> "YYYY-MM-DD"` (휴대폰 현지 시간)
- Produces: notebook에 더하는 메서드
  - `memoOfDay(day: string) -> memo | null`
  - `saveMemo(day: string, patch: { text?, asked? }) -> id | null` — 그날 메모가 없으면 `{ type: "memo", day, text: "", asked: [] }`로 새로 만들고, 있으면 고친다. `createdAt`은 처음 저장한 시각 그대로. 저장 실패면 `null`.
  - `addMemoAsk(day: string, { query, found: [{ qaId, q, a }] }) -> id | null` — 같은 `query`(앞뒤 띄어쓰기 지운 글)가 이미 있으면 바꾸고, 없으면 뒤에 더한다. 메모가 없으면 만든다.
- 바뀌는 것: `lastAnswers()`는 상황 질문을 거쳐 만든 기록(`type`이 없고 `answers`가 객체인 항목)만 보고, 그 가운데 가장 최근 것의 답을 돌려준다. 메모나 다른 종류의 항목에서는 절대 가져오지 않는다(김영균 지시, 2026-11-30). `lastPageOfSituation`은 그대로(메모에는 `situation`이 없다). 메모는 `listPages()`에 함께 나온다.

- [ ] **Step 1: 실패하는 테스트 쓰기**
  - `todayKey는 현지 날짜를 쓴다`: `new Date(2026, 10, 30, 23, 59).getTime()` → `"2026-11-30"`, `new Date(2026, 11, 1, 0, 1)` → `"2026-12-01"`.
  - `같은 날 saveMemo는 하나만 만들고 createdAt을 지킨다`: 두 번 저장 → `listPages()`의 메모 1개, `createdAt` 첫 값, `text`는 두 번째 값.
  - `addMemoAsk는 같은 질문을 한 번만 남긴다`: 같은 query 두 번, 다른 query 한 번 → `asked` 길이 2.
  - `메모가 가장 최근이어도 lastAnswers는 기록의 답`: 기록 저장 → 메모 저장 → `lastAnswers()`가 기록의 `answers`.
  - `메모만 있으면 lastAnswers는 null`: 메모만 저장 → `null`. 메모에 `answers` 칸을 억지로 넣어도 `null`.
  - `저장소가 던지면 saveMemo와 addMemoAsk는 null`: `setItem`이 던지는 저장소.
- [ ] **Step 2: 실패 확인** — `cd app && node --test test/notebook.test.mjs` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋**

### Task 5: 메모 화면과 첫 화면

**Files:**
- Create: `app/public/screens/memo.mjs`
- Modify: `app/public/app.js` (`route`에 `memo`, 메모 응급 확인, 메모 임시 글, `ctx`에 더할 것)
- Modify: `app/public/screens/cover.mjs`
- Modify: `app/public/style.css`

**Interfaces:**
- Consumes: `findQa`(작업 3), `todayKey`·`memoOfDay`·`saveMemo`·`addMemoAsk`(작업 4), `qaItem`(작업 1)
- 주소: `#/memo/today`(오늘 메모. 있으면 그 메모, 없으면 빈 칸), `#/memo/<id>`(저장한 메모, 지난 날짜도 고칠 수 있음. 없는 id면 기록 없음 안내)
- `app.js`에 더하는 것
  - `memoDraft = { key, text, query } | null` — 화면을 떠나기 전 적던 글. `key`는 `"today"`나 메모 id. 같은 `key`로 다시 그리면 칸을 채우고 지운다. 다른 화면(응급 화면 제외)으로 가면 버린다.
  - `checkMemoEmergency(texts: string[], next: string) -> boolean` — `detectEmergency`로 찾아, 이번 메모 화면에서 처음 보는 종류가 있으면 `pendingEmergency = { kinds, next, quote }`를 두고 `#/emergency`로 보낸 뒤 `true`. 본 종류는 메모 화면에 처음 들어올 때 비운다. `session`은 쓰지 않는다.
- 화면: 노랑 띠(뒤로 "처음 화면", 제목 "<n월 n일> 메모"), "오늘 있었던 일" 여러 줄 칸, "궁금한 것 묻기" 한 줄 칸과 "찾아보기", 찾은 질문(`qaItem`, 저장한 답은 `savedText`로), "저장하기", "위급할 때 연락처". 캐릭터 그림(`simcheong`)을 쓰지 않는다.
  - 찾아보기: 응급 확인 → `findQa` → 결과가 있으면 `addMemoAsk`로 바로 저장하고 펼친다. 결과가 없으면 못 찾음 문구, `#/topics` 링크, `sourceOf("ltc")`의 전화 버튼.
  - 저장하기: 응급 확인 → `saveMemo`. 실패하면 저장 실패 문구를 `role="status"`로 알리고 칸은 그대로.
  - 저장한 `asked`를 다시 그릴 때 `qaOf(qaId)`가 없으면 질문 글과 저장한 답만 보여 준다.
- 첫 화면: "우리 상황에 맞는 제안 받기" 아래 두 번째 버튼 "오늘 있었던 일 적기"(`#/memo/today`). "최근 기록" 카드는 `type !== "memo"`인 첫 항목. "지난 기록"은 최근 기록 카드에 쓴 항목만 빼고 기록과 메모를 섞어 5개, 메모 줄은 이름 "메모", 주소 `#/memo/<id>`. 같은 날 기록과 메모는 두 줄로 따로 나온다.
- 모든 기록 지우기: 첫 화면 맨 아래(`cover-foot` 아래)에 글 버튼 "모든 기록 지우기". 저장한 항목이 하나도 없으면 그리지 않는다. 누르면 `window.confirm("이 휴대폰에 저장한 기록과 메모를 모두 지울까요? 지우면 되살릴 수 없어요.")` → 확인이면 `notebook.clearAll()` 뒤 첫 화면을 다시 그린다. 글자 크기 설정(`dolbom.prefs.v1`)은 지우지 않는다. 통합 스펙 9절 P0.

- [ ] **Step 1: 화면 만들기**
- [ ] **Step 2: 완성 기준 확인** — 스펙 "완성 기준" 1, 2, 4, 5, 6을 브라우저에서 하나씩 본다. 5는 "어제부터 불러도 대답이 없어요"를 메모 칸에 넣고 저장하기 → 응급 안내 → "닫기" → 적은 글이 그대로인지. 6은 개발자 도구 네트워크 기록에 메모와 질문 글이 담긴 요청이 없는지.
- [ ] **Step 3: 사생활 창에서 저장 실패 문구 확인**
- [ ] **Step 3-1: 모든 기록 지우기 확인** — 기록 하나와 메모 하나를 만든 뒤 누르고 확인 → 첫 화면이 처음 온 사람 화면이 되고, 새로고침해도 비어 있고, "글자 크게" 설정은 남아 있다. 취소를 누르면 그대로다.
- [ ] **Step 4: `npm test` 통과 후 커밋과 PR 2** (작업 2～5를 함께)

### Task 6: 카톡으로 보낼 글 복사

**Files:**
- Create: `app/src/share.mjs`
- Create: `app/test/share.test.mjs`
- Modify: `app/src/server/handler.mjs:36` (`"share.mjs"`)
- Modify: `app/public/screens/page.mjs` (아래쪽 `page-foot` 위에 노랑 버튼), `app/public/style.css`

**Interfaces:**
- Produces: `shareText(page, content, { dateText: string }) -> string` — 줄 순서: `[돌봄수첩] <dateText> <상황 제목>`, 빈 줄, "오늘 적은 내용"(있을 때), "고른 돌봄 방법"(비교 상황일 때), "가장 먼저 살펴볼 제안: <제목>"(카드가 화면에 있을 때), "연락할 곳"(그 제안의 `contact_ids` 가운데 `content.sources`에 있는 것, `이름 전화번호`), 빈 줄, 확인 문구 "제안 내용은 틀릴 수 있어요. 신청하기 전에 공단(1577-1000)이나 담당 기관에 확인해 주세요." 링크 주소는 넣지 않는다.
- 버튼은 `navigator.clipboard.writeText`, 실패하면 숨긴 `textarea`를 골라 `document.execCommand("copy")`. 결과를 `role="status"`로 "복사했어요. 카톡 대화방에 붙여 넣어 주세요." 또는 "복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요."(이때 글을 화면에 펼친다). 메모 화면에는 버튼을 두지 않는다.

- [ ] **Step 1: 실패하는 테스트 쓰기** — 낙상 사례(`test/cases.mjs`)로 만든 페이지와 `visibleContent(loadContent())`
  - `날짜, 상황, 첫 제안, 연락처 번호가 들어간다`
  - `확인 전 자료의 번호는 넣지 않는다`: 첫 제안의 `contact_ids`에 `sources`에 없는 id를 섞어도 그 번호가 없다.
  - `첫 제안이 화면에서 빠졌으면 그 줄과 연락할 곳을 생략하고 멈추지 않는다`
  - `링크 주소가 없다`: 결과에 `http`가 없다.
- [ ] **Step 2: 실패 확인** — `cd app && node --test test/share.test.mjs` → FAIL
- [ ] **Step 3: 구현** → **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 화면 확인** — 기록 화면에서 버튼을 누르고 붙여 넣은 글에 날짜, 상황, 첫 제안, 연락할 곳이 있는지(통합 스펙 11절 손 점검 8번 뒷부분).
- [ ] **Step 6: 커밋과 PR 3**

### Task 7: 상황이 바뀌었어요

**Files:**
- Modify: `app/public/app.js` (`newSessionFromPage`, `ctx`에 더하기)
- Modify: `app/public/screens/page.mjs` (아래쪽 버튼)

**Interfaces:**
- Produces: `newSessionFromPage(page) -> session | null` — `situationOf(page.situation)`이 없거나 `ready === false`면 `null`. 아니면 `newSession(page.situation)`을 만든 뒤 `answers`를 `cleanAnswers(page.answers)`로 바꾸고(`lastBasic`은 `newSession`이 만든 그대로), `methodId = page.methodId`, `worry`와 보충 질문은 비운다.
- 버튼 "상황이 바뀌었어요": 기록 화면의 "이럴 때 다시 제안을 받아 보세요" 아래. 누르면 `newSessionFromPage` → `#/q/<첫 단계>`. `null`이면 버튼을 그리지 않는다. 새 기록의 "지난번과 달라진 것", 체크 유지, "지난번에 없던 제안"은 이미 있는 `lastPageOfSituation`·`carryChecks`·`changedAnswers`가 맡는다.

- [ ] **Step 1: 만들기**
- [ ] **Step 2: 손 점검** — 통합 스펙 11절 7번: 질문 두 개를 열고 제안 하나를 체크한 뒤 "상황이 바뀌었어요"로 답 하나를 바꾸면, 새 기록에 "지난번과 달라진 것"이 한 줄, 체크가 남아 있고, 첫 화면 목록에 두 줄, 첫 기록을 열면 그날 본 답이 그대로.
- [ ] **Step 3: `npm test` 통과 후 커밋과 PR 4**

### Task 8: 설문 링크와 다시 배포

**Files:**
- Modify: `app/src/server/handler.mjs` (`createHandler({ ..., surveyUrl })`, `/api/content` 응답에 `surveyUrl`)
- Modify: `app/server.mjs` (`process.env.SURVEY_URL`)
- Modify: `app/public/app.js` (`footer`에 링크)
- Modify: `app/Dockerfile` 머리 주석의 배포 명령, `app/README.md` 환경 변수 줄
- Test: `app/test/server.test.mjs`

**Interfaces:**
- `surveyUrl`은 `https://`로 시작하는 문자열일 때만 `/api/content` JSON에 넣는다. 아니면 넣지 않는다.
- `footer`는 `content.surveyUrl`이 있을 때만 "써 보신 의견 남기기"(`target="_blank" rel="noopener noreferrer"`)를 둔다. 표지, 기록, 응급 화면처럼 `help: false`인 화면에도 둔다.

- [ ] **Step 1: 실패하는 테스트** — `surveyUrl: "https://forms.gle/x"` → `/api/content`에 그 값, `"javascript:alert(1)"` → `surveyUrl` 없음, 주지 않으면 없음.
- [ ] **Step 2: 실패 확인 → 구현 → 통과 확인** — `cd app && node --test test/server.test.mjs`
- [ ] **Step 3: 커밋과 PR 5**
- [ ] **Step 4: 배포 전 멈추고 사용자에게 확인** — 설문 주소를 받고, 아래 명령을 보여 준 뒤 승인받는다. 공개 주소가 바뀌는 일이라 승인 없이 실행하지 않는다.

```bash
cd app && onpod app deploy --build . --shape single --free-tier --name carenote --port 7860 --no-ai-ready --env SURVEY_URL=<설문 주소>
```

- [ ] **Step 5: 배포 확인** — `https://carenote.onpod.ai`에서 DEV 표시가 없는지, 상황이 다섯 개인지, 메모와 찾아보기, 카톡 복사, 상황이 바뀌었어요, 설문 링크가 되는지 휴대폰 폭으로 본다.
