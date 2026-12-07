import { test } from "node:test";
import assert from "node:assert/strict";
import { concatList, scheduleSay } from "../record.mjs";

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
