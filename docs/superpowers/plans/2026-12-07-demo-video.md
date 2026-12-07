# 데모 영상 자동 제작 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 명령 세 번(음성 → 녹화 → 합성)으로 12/12 발표용 2분 30초 데모 영상 `tools/demo-video/out/demo.mp4`를 만들고, 녹화 전에 눈에 띄는 화면 문제 세 곳을 고친다.

**Architecture:** 장면 목록(`scenes.mjs`) 하나가 내레이션 원고, 자막, 화면 조작을 함께 갖는다. `tts.mjs`가 장면별 음성과 길이를 만들고, `record.mjs`가 음성 길이만큼 장면을 멈추며 Playwright로 녹화해 장면 시작 시각을 남기고, `compose.mjs`가 ffmpeg로 1920×1080 화면에 휴대폰 화면, 자막, 음성을 합친다. 세 스크립트는 `out/`의 파일로만 연결된다.

**Tech Stack:** Node 22 (ESM, `node --test`), Playwright(Chromium, 캐시에 이미 설치됨), ElevenLabs Text-to-Speech API, ffmpeg/ffprobe(`/opt/homebrew/bin`).

**Spec:** `docs/superpowers/specs/2026-12-07-demo-video-design.md`

## Global Constraints

- 영상 길이 2:15～2:45, 1920×1080, H.264 + AAC mp4.
- 녹화 대상은 `http://localhost:8790`(launch.json `dolbom-demo`: `--env-file=app/.env`, `SHOW_UNVERIFIED` 없음). AI가 켜져 있어야 한다.
- 휴대폰 화면은 뷰포트 390×844, deviceScaleFactor 2.
- 키는 환경 변수로만 읽는다: `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`. `tools/demo-video/.env`에 두고 커밋하지 않는다. 키 값을 출력하지 않는다.
- `tools/demo-video/out/`, `tools/demo-video/node_modules/`, `tools/demo-video/.env`는 `.gitignore`에 넣는다.
- 내레이션 전체 500～800자. 화면 결과를 실제 보호자 통계처럼 말하지 않는다.
- 코드 주석과 커밋 메시지는 한국어, Claude 공동 저자 표기 없음. `git add`는 파일을 지정한다.
- 화면 수정(Task 1)과 영상 도구(Task 2～5)는 PR을 나눈다.

## Review Focus

- AI 응답이 늦을 때(최대 25초): 기록 화면이 뜨기 전에 다음 조작을 하면 장면이 깨진다 → `record.mjs`가 기록 화면의 "가장 먼저 살펴볼 제안"이 보일 때까지 기다린다(Task 4 Step 3).
- 이전 녹화의 기록이 남아 있을 때: 첫 화면에 "최근 기록"이 떠서 시나리오가 달라진다 → 매 녹화를 새 브라우저 컨텍스트로 시작한다(Task 4 Step 3).
- ElevenLabs 키가 없거나 한도를 넘었을 때: 음성 없이도 녹화와 합성이 끝까지 돌아야 한다 → `tts.mjs`는 키가 없으면 장면별 기본 길이로 `durations.json`만 쓰고 0으로 끝난다(Task 3 테스트).
- 원고를 고쳤을 때: 바뀐 장면만 다시 합성해야 한도를 아낀다 → 원고 해시로 캐시한다(Task 3 테스트).
- 화면 글자가 흐릴 때: Playwright 기본 녹화는 비트레이트가 낮다 → Task 4 Step 5에서 프레임을 뽑아 확인하고, 흐리면 CDP screencast로 바꾼다.

---

### Task 1: 녹화 전 화면 다듬기 (별도 PR)

**Files:**
- Modify: `app/public/screens/questions.mjs:69` (choiceGroup의 보조 문구), `:200-213` (칸 하나 화면), `:166-170` (단계 수)
- Modify: `app/public/app.js:318-327` 근처 (단계 총수 함수 추가, ctx에 노출)
- Modify: `app/public/screens/page.mjs:136-150` (contactList)

브랜치: `origin/main`에서 `yeongkyunkr-dot/screen-polish`. 화면 코드는 단위 테스트가 없으므로 브라우저로 확인한다.

- [ ] **Step 1: "여러 개 고를 수 있어요" 중복 제거.** 칸 하나짜리 화면은 제목 아래 lead로 이미 보여 주므로, 그때 `choiceGroup`에 `hint: false`를 넘기고 `choiceGroup`은 `hint === false`이면 보조 문구를 그리지 않는다.
- [ ] **Step 2: 단계 총수가 중간에 늘지 않게.** `app.js`에 `stepTotal(): number`를 만든다. 값은 `steps()`에서 followups를 뺀 수에, 아직 붙지 않았지만 `when`의 키 중 답하지 않은 것이 있는 조건부 질문 수를 더한 것이다. `questions.mjs`의 `counted` 대신 `ctx.stepTotal()`을 쓴다. 결과: 처음부터 8로 보이고, 돌봄 답에 따라 붙지 않으면 2단계에서 7로 한 번만 줄어든다.
- [ ] **Step 3: 같은 번호 전화 버튼 한 번만.** `contactList`에서 앞서 나온 자료와 전화번호가 같으면 그 자료의 전화 버튼을 그리지 않는다(이름과 홈페이지 링크는 둔다).
- [ ] **Step 4: 확인.** `cd app && npm test` 통과. `dolbom-demo` 서버에서 390×844로 낙상 흐름을 걸어 2·3번 화면 문구 한 번, 단계 표시 `1 / 8`부터 시작, 첫 제안의 "연락처와 근거 보기"에 `1577-1000 전화하기`가 한 번인지 본다.
- [ ] **Step 5: 커밋하고 PR.** `git add app/public/screens/questions.mjs app/public/app.js app/public/screens/page.mjs` → 커밋 "질문 화면 보조 문구 중복과 단계 수 변동, 같은 번호 전화 버튼 중복을 고침" → push, PR.

### Task 2: 장면 목록과 내레이션 원고

**Files:**
- Create: `tools/demo-video/package.json` (`"type": "module"`, devDependency `playwright`, scripts `test`, `tts`, `record`, `compose`, `all`)
- Create: `tools/demo-video/scenes.mjs`
- Create: `tools/demo-video/test/scenes.test.mjs`
- Modify: `.gitignore` (위 세 경로)

브랜치: `yeongkyunkr-dot/demo-video`(이미 있음, spec이 올라가 있음).

**Interfaces:**
- Produces: `export const SCENES: Array<{ id: string, caption: string, narration: string, run: (h: Helpers) => Promise<void> }>`
- Produces: `Helpers = { tap(text: string): Promise<void>, type(text: string): Promise<void>, pause(ms: number): Promise<void>, scrollTo(text: string): Promise<void>, waitFor(text: string, ms?: number): Promise<void> }` — Task 4가 만든다. `tap`은 보이는 글자가 정확히 같은 버튼·링크·보기를 눌러 0.6초 쉰다.

- [ ] **Step 1: 실패하는 테스트.** `scenes.test.mjs`:
  - `SCENES.map(s => s.id)`가 `["home", "questions", "compare", "record", "two-weeks", "share"]`
  - 모든 장면의 `caption`, `narration`이 비어 있지 않고 `run`이 함수
  - 내레이션 글자 수 합이 500 이상 800 이하
  - 어느 내레이션에도 `"지난번에 없던 제안"`이 없다(다른 상황 사이에서는 그 표시가 나오지 않음)
- [ ] **Step 2:** `npm test`로 실패 확인.
- [ ] **Step 3: `scenes.mjs` 작성.** 조작은 spec의 시나리오 표를 그대로 따른다. 2주 뒤 장면은 첫 화면 → "우리 상황에 맞는 제안 받기" → "입원했거나 곧 퇴원해요" → "지금도 맞아요" → 이후 질문은 처음 보이는 보기로 답 → 돌봄 방법은 "방법은 나중에 정할게요" → 기록. 원고는 아래 문안을 쓴다(사용자 검토 대상).

| id | caption | narration |
|---|---|---|
| home | 처음 쓰는 날 | 어젯밤 어머니가 화장실에서 넘어지셨어요. 진료는 받고 집에 오셨지만, 혼자 계실 낮 시간이 걱정입니다. 돌봄수첩을 엽니다. |
| questions | 상황 고르고 답하기 | 지금 일어난 일을 고르고, 등급과 지금 받는 돌봄, 가족 여건을 차례로 답합니다. 대부분 한 번씩 누르면 끝나요. 마지막으로 가장 걱정되는 일을 한 줄 적습니다. |
| compare | 돌봄 방법 비교 | 이 상황에서 고를 수 있는 돌봄 방법 세 가지가 좋은 점과 어려운 점으로 나란히 나옵니다. 평일 낮에 곁에 있을 가족이 없다는 답을 보고, 단기보호나 가족 교대가 맞을 수 있다고 짚어 줘요. |
| record | 오늘 할 일과 연락할 곳 | 방법을 고르면 오늘 날짜로 기록이 생깁니다. 가장 먼저 살펴볼 제안과 그 이유, 전화할 곳과 근거 자료가 함께 나와요. |
| two-weeks | 2주 뒤, 상황이 바뀌었을 때 | 2주 뒤, 어머니가 다시 넘어져 입원하셨어요. 이번에는 입원 상황을 고릅니다. 지난번에 적은 내용은 그대로 이어받아서, 바뀐 것만 확인하면 됩니다. 퇴원 뒤를 준비하는 새 제안이 나와요. |
| share | 가족과 나누기 | 정리된 내용은 카톡으로 복사해 형제에게 바로 보낼 수 있어요. 상황이 바뀔 때마다 수첩에 기록이 한 장씩 쌓입니다. |

- [ ] **Step 4:** `npm test` 통과.
- [ ] **Step 5: 커밋.** spec, 이 계획, `package.json`, `package-lock.json`, `scenes.mjs`, 테스트, `.gitignore`.

### Task 3: 장면별 음성 (`tts.mjs`)

**Files:**
- Create: `tools/demo-video/tts.mjs`
- Create: `tools/demo-video/test/tts.test.mjs`

**Interfaces:**
- Consumes: `SCENES`
- Produces: `out/audio/<id>.mp3`, `out/durations.json` = `{ [id]: number /* ms */ }`
- Produces: `export function textHash(text: string): string` (sha256 앞 12자), `export function fallbackMs(text: string): number` (글자 수 × 200ms, 최소 3000), `export async function synthesizeAll(scenes, { apiKey, voiceId, outDir, fetchImpl }): Promise<Record<string, number>>`

- [ ] **Step 1: 실패하는 테스트.**
  - `fallbackMs("가".repeat(10)) === 3000`, `fallbackMs("가".repeat(50)) === 10000`
  - `apiKey` 없이 `synthesizeAll`을 부르면 `fetchImpl`을 한 번도 부르지 않고 각 장면에 `fallbackMs` 값을 돌려준다
  - 가짜 `fetchImpl`로 두 번 부르면 두 번째에는 호출이 0회다(`out/audio/<id>.<hash>.mp3`가 있으면 건너뜀; 임시 폴더 사용)
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3: 구현.** `POST https://api.elevenlabs.io/v1/text-to-speech/{voiceId}?output_format=mp3_44100_128`, 헤더 `xi-api-key`, 본문 `{ text, model_id: "eleven_multilingual_v2" }`. 파일은 `<id>.<hash>.mp3`로 저장하고 `<id>.mp3`로 복사한다. 길이는 `ffprobe -v error -show_entries format=duration -of csv=p=0`. CLI로 실행하면 `process.loadEnvFile(".env")`(있을 때만) 뒤 실행하고, `ELEVENLABS_VOICE_ID`가 없고 키는 있으면 `GET /v1/voices`의 이름과 id 목록을 출력하고 종료 코드 1로 끝난다.
- [ ] **Step 4:** `npm test` 통과, `npm run tts`(키 없이)로 `out/durations.json` 생성 확인.
- [ ] **Step 5: 커밋.**

### Task 4: 자동 녹화 (`record.mjs`)

**Files:**
- Create: `tools/demo-video/record.mjs`
- Create: `tools/demo-video/test/record.test.mjs`

**Interfaces:**
- Consumes: `SCENES`, `out/durations.json`
- Produces: `out/raw.webm`, `out/timeline.json` = `[{ id, startMs, endMs }]` (영상 시작 기준)
- Produces: `export function holdMs(actionMs: number, narrationMs: number): number` = `max(actionMs, narrationMs + 400)` — 장면 총길이

- [ ] **Step 1: 실패하는 테스트.** `holdMs(5000, 3000) === 5000`, `holdMs(2000, 3000) === 3400`.
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3: 구현.** 매번 새 `browser.newContext({ viewport: {width:390,height:844}, deviceScaleFactor: 2, locale: "ko-KR", recordVideo: { dir: "out/video", size: { width: 780, height: 1688 } } })`. `BASE_URL`(기본 `http://localhost:8790`)을 열고 서버가 응답하지 않으면 "dolbom-demo 서버를 먼저 켜 주세요"를 출력하고 1로 끝난다. 장면마다 시작 시각을 재고 `run(h)` 뒤 `holdMs`를 채울 때까지 기다린다. `record`와 `two-weeks` 장면은 `h.waitFor("가장 먼저 살펴볼 제안", 30000)`로 AI 응답을 기다린다. 끝나면 영상 파일을 `out/raw.webm`으로 옮기고 timeline을 쓴다. 카톡 복사는 컨텍스트에 `clipboard-read`, `clipboard-write` 권한을 준다.
- [ ] **Step 4:** `npm test` 통과. `dolbom-demo` 서버를 켜고 `npm run record` → `out/raw.webm`과 6개 항목의 timeline 확인.
- [ ] **Step 5: 화질 확인.** `ffmpeg -ss <record 장면 중간> -i out/raw.webm -frames:v 1 out/check.png`를 열어 본문 글자가 또렷한지 본다. 흐리면 녹화를 CDP `Page.startScreencast`(jpeg, quality 90)로 바꿔 프레임을 받아 ffmpeg로 30fps mp4를 만든다(같은 `out/raw.*`, timeline 형식 유지).
- [ ] **Step 6: 커밋.**

### Task 5: 합성 (`compose.mjs`)과 최종 영상

**Files:**
- Create: `tools/demo-video/compose.mjs`
- Create: `tools/demo-video/test/compose.test.mjs`
- Create: `tools/demo-video/README.md` (준비물, 키 넣는 법, 명령 세 줄)

**Interfaces:**
- Consumes: `out/raw.*`, `out/timeline.json`, `out/audio/<id>.mp3`(있는 것만), `SCENES[].caption`
- Produces: `out/demo.mp4`
- Produces: `export function audioFilter(entries: Array<{ index: number, startMs: number }>): string`, `export function captionFilter(timeline, captions: Record<string,string>, fontFile: string): string`

- [ ] **Step 1: 실패하는 테스트.**
  - `audioFilter([{index:1,startMs:0},{index:2,startMs:12500}])`가 `adelay=0|0`, `adelay=12500|12500`, `amix=inputs=2`를 포함
  - `audioFilter([])`는 `""`
  - `captionFilter`가 장면마다 `between(t,<start>,<end>)`(초, 소수 셋째 자리)로 drawtext를 하나씩 만들고, 작은따옴표와 콜론을 이스케이프한다
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3: 구현.** 배경색은 `docs/design-system.md`의 종이색, 휴대폰 화면은 높이 1000px로 줄여 왼쪽에서 3/10 지점 가운데에 두고 모서리를 둥글게(마스크) 한다. 자막은 오른쪽 영역에 장면 번호와 caption, 글꼴은 `/System/Library/Fonts/AppleSDGothicNeo.ttc`. 음성이 하나도 없으면 무음 오디오 트랙을 넣는다. 출력 `-c:v libx264 -pix_fmt yuv420p -crf 18 -c:a aac`.
- [ ] **Step 4:** `npm test` 통과, `npm run compose` → `ffprobe`로 1920×1080, 길이 2:15～2:45 확인. 영상을 직접 열어 장면 전환과 음성이 맞는지 본다.
- [ ] **Step 5: 커밋하고 PR.** README 포함. PR 본문에 영상 파일은 레포에 없고 만드는 명령만 있다고 적는다.
