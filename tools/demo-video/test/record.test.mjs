import { test } from "node:test";
import assert from "node:assert/strict";
import { concatList } from "../record.mjs";

test("프레임 목록은 다음 프레임까지의 시간을 duration으로 쓰고 마지막 프레임을 한 번 더 적는다", () => {
  const out = concatList([{ file: "000000.jpg", t: 0 }, { file: "000001.jpg", t: 1.5 }], 4);
  assert.equal(
    out,
    "ffconcat version 1.0\nfile '000000.jpg'\nduration 1.500\nfile '000001.jpg'\nduration 2.500\nfile '000001.jpg'\n"
  );
});

import { holdUntil } from "../record.mjs";

test("내레이션 시작 표시가 있으면 그때부터 내레이션+1.2초를 채운다", () => {
  // 장면 시작 0, AI를 기다려 8초에 내레이션 시작, 조작은 10초에 끝, 내레이션 5초
  assert.equal(holdUntil({ startMs: 0, narrateMs: 8000, actionEndMs: 10000 }, 5000), 14200);
  // 표시가 없으면 장면 시작부터
  assert.equal(holdUntil({ startMs: 0, narrateMs: null, actionEndMs: 2000 }, 3000), 4200);
});
