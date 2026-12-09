import { test } from "node:test";
import assert from "node:assert/strict";
import { applyCuts, concatList, scheduleSay, subtitleMs, talkMs, talkScript } from "../record.mjs";

test("프레임 목록은 다음 프레임까지의 시간을 duration으로 쓰고 마지막 프레임을 한 번 더 적는다", () => {
  const out = concatList([{ file: "000000.jpg", t: 0 }, { file: "000001.jpg", t: 1.5 }], 4);
  assert.equal(
    out,
    "ffconcat version 1.0\nfile '000000.jpg'\nduration 1.500\nfile '000001.jpg'\nduration 2.500\nfile '000001.jpg'\n"
  );
});

test("문장은 앞 문장이 끝나고 잠깐 쉰 뒤에 시작하고, 앞 문장이 이미 끝났으면 바로 시작한다", () => {
  // 앞 문장이 5초에 끝나는데 3초에 다음 문장을 부르면 5.35초까지 기다린다
  assert.deepEqual(scheduleSay(3000, 5000, 2000), { startMs: 5350, endMs: 7350 });
  // 앞 문장이 이미 끝났으면 지금 시작
  assert.deepEqual(scheduleSay(9000, 5000, 2000), { startMs: 9000, endMs: 11000 });
  // 첫 문장
  assert.deepEqual(scheduleSay(100, null, 1000), { startMs: 100, endMs: 1100 });
});

test("잘라 낸 구간 뒤의 프레임·문장·장면 시각을 앞으로 당기고, 구간 끝에 보이던 화면은 구간 시작에 남긴다", () => {
  const frames = [
    { file: "a", t: 0 },
    { file: "b", t: 2 }, // 기다리는 화면
    { file: "c", t: 5 }, // 기다리는 중 바뀐 화면(잘림)
    { file: "d", t: 12 }, // 답이 뜬 화면
  ];
  const lines = [{ id: "x", startMs: 500, endMs: 1500 }, { id: "y", startMs: 12500, endMs: 14000 }];
  const scenes = [{ id: "s1", startMs: 0, endMs: 3000 }, { id: "s2", startMs: 3000, endMs: 15000 }];
  // 3초부터 11초까지 8초를 잘라 낸다
  const out = applyCuts({ frames, lines, scenes, endT: 15 }, [{ startMs: 3000, endMs: 11000 }]);
  assert.deepEqual(out.frames.map((f) => [f.file, f.t]), [["a", 0], ["b", 2], ["c", 3], ["d", 4]]);
  assert.deepEqual(out.lines.map((l) => [l.startMs, l.endMs]), [[500, 1500], [4500, 6000]]);
  assert.deepEqual(out.scenes.map((s) => [s.startMs, s.endMs]), [[0, 3000], [3000, 7000]]);
  assert.equal(out.endT, 7);
});

test("잘라 낼 구간이 없으면 그대로 둔다", () => {
  const frames = [{ file: "a", t: 0 }, { file: "b", t: 1 }];
  const out = applyCuts({ frames, lines: [], scenes: [{ id: "s", startMs: 0, endMs: 2000 }], endT: 2 }, []);
  assert.deepEqual(out.frames, frames);
  assert.equal(out.endT, 2);
});

test("발표자 대본 시간은 공백 뺀 글자 4.5자에 1초씩 잡고 숨 1초를 더한다", () => {
  assert.equal(talkMs(""), 0);
  assert.equal(talkMs("가나다 라마바 사아자"), 3000); // 9자 → 2초 + 1초
});

test("발표자 대본에는 장면 시각, 화면 자막, 말할 것이 들어간다", () => {
  const md = talkScript(
    [{ id: "a", caption: "처음", lines: ["하나.", "둘."], talk: "근거를 말합니다." }],
    [{ id: "a", startMs: 1000, endMs: 13000 }]
  );
  assert.match(md, /## 1\. 처음 \(0:00～0:12\)/);
  assert.match(md, /화면 자막: 하나\. 둘\./);
  assert.match(md, /\*\*말할 것:\*\* 근거를 말합니다\./);
});

test("무음판 자막은 글자당 0.15초, 짧아도 1.2초 띄운다", () => {
  assert.equal(subtitleMs("가".repeat(20)), 3000);
  assert.equal(subtitleMs("짧다"), 1200);
});
