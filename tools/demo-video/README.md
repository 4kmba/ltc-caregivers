# 데모 영상 만들기

12/12 발표 8번 슬라이드에 넣을 돌봄수첩 데모 영상을 명령 세 번으로 만듭니다. 설계는 [데모 영상 설계](../../docs/superpowers/specs/2026-12-07-demo-video-design.md)에 있습니다. 영상 파일과 음성 파일은 레포에 올리지 않고, 만드는 방법만 둡니다.

## 준비물

- Node 22.9 이상, ffmpeg와 ffprobe(`brew install ffmpeg`), Google Chrome
- 글꼴 Pretendard(자막용). 없으면 Apple SD Gothic Neo로 그립니다.
- `cd tools/demo-video && npm install`
- 음성을 넣으려면 이 폴더에 `.env`를 만들고 Typecast 키를 넣습니다. 키가 없으면 음성 없이 영상만 만듭니다.

```
TYPECAST_API_KEY=
# 목소리를 바꿀 때만
TYPECAST_VOICE_ID=
```

## 만드는 순서

1. 녹화용 서버를 켭니다. AI 키가 있는 `app/.env`를 읽고, 두 사람이 확인한 자료만 보이게 `SHOW_UNVERIFIED` 없이 켭니다.

```bash
node --env-file=app/.env app/server.mjs
```

포트는 `PORT=8790`으로 맞추거나, 다른 포트면 녹화할 때 `BASE_URL`을 줍니다.

2. 음성, 녹화, 합성을 차례로 실행합니다.

```bash
cd tools/demo-video && npm run all
```

| 명령 | 하는 일 | 결과 |
|---|---|---|
| `npm run tts` | 내레이션을 문장마다 Typecast로 합성하고 길이를 잼. 같은 문장은 다시 합성하지 않음 | `out/audio/*.mp3`, `out/durations.json` |
| `npm run record` | 장면대로 앱을 눌러 가며 휴대폰 화면(780×1688)을 녹화. `h.say`를 부른 순간을 그 문장의 시작으로 적고, 앞 문장이 끝날 때까지 다음 문장을 미룸 | `out/raw.mp4`, `out/timeline.json` |
| `npm run compose` | 1920×1080 화면에 휴대폰 화면, 장면 제목, 화자 카드, 아래 가운데 영화식 자막, 음성을 합침 | `out/demo.mp4` |

## 고치는 곳

- 장면 순서, 화면 조작, 장면 제목, 내레이션 문장: `scenes.mjs`. 문장은 `lines`에 적고, `run` 안에서 그 문장이 설명하는 조작 바로 앞에 `h.say("문장")`를 둡니다. 문장이 설명하는 화면 영역은 `h.say` 바로 뒤에 `h.spot("글자", "선택자")`로 가리킵니다(노란 틀과 주변 어둡게). 문장을 고치면 그 문장 음성만 다시 만듭니다.
- 오른쪽 화자 카드: `scenes.mjs`의 `SPEAKER`. 질문에 고른 답과 맞춰 둡니다.
- 목소리와 말투: `tts.mjs`의 `DEFAULT_VOICE_ID`, `MODEL`, `requestFor`
- 화면 배치와 색: `compose.mjs` 위쪽 `COLOR`, `PHONE`

앱 화면이 바뀌어 녹화가 멈추면, 오류에 나온 글자("…를 화면에서 찾지 못했어요")를 `scenes.mjs`에서 찾아 새 화면의 글자로 고칩니다.

```bash
npm test
```
