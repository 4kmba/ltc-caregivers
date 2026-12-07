import { test } from "node:test";
import assert from "node:assert/strict";
import { holdMs } from "../record.mjs";

test("장면 길이는 조작 시간과 내레이션+0.4초 중 긴 쪽", () => {
  assert.equal(holdMs(5000, 3000), 5000);
  assert.equal(holdMs(2000, 3000), 3400);
});

import { concatList } from "../record.mjs";

test("프레임 목록은 다음 프레임까지의 시간을 duration으로 쓰고 마지막 프레임을 한 번 더 적는다", () => {
  const out = concatList([{ file: "000000.jpg", t: 0 }, { file: "000001.jpg", t: 1.5 }], 4);
  assert.equal(
    out,
    "ffconcat version 1.0\nfile '000000.jpg'\nduration 1.500\nfile '000001.jpg'\nduration 2.500\nfile '000001.jpg'\n"
  );
});
