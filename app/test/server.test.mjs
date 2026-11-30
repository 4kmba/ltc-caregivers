import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createCall } from "../src/ai/client.mjs";
import { loadContent, visibleContent } from "../src/content.mjs";
import { createHandler } from "../src/server/handler.mjs";
import { CASES } from "./cases.mjs";

// node:http 서버(스펙 8절 온디바이스 원칙). 실제 AI는 부르지 않는다. 키를 비워 둔 createCall을 쓴다.

const content = loadContent();
const call = createCall({ apiKey: "" });
const fallCase = CASES.find((c) => c.situation === "fall");
const fallInput = { situation: fallCase.situation, answers: fallCase.answers, methodId: null, worry: fallCase.worry, followups: [] };

// 정적 파일은 임시 publicDir에 만든다.
const publicDir = fs.mkdtempSync(path.join(os.tmpdir(), "dolbom-public-"));
fs.writeFileSync(path.join(publicDir, "index.html"), "<!doctype html><title>돌봄수첩</title>", "utf-8");
fs.writeFileSync(path.join(publicDir, "app.css"), "body{}", "utf-8");
fs.mkdirSync(path.join(publicDir, "fonts"));
fs.writeFileSync(path.join(publicDir, "fonts", "x.woff"), "wOFF");
// 내보내면 안 되는 것: 점 파일, 점 폴더, 밖을 가리키는 심볼릭 링크(파일, 폴더)
fs.writeFileSync(path.join(publicDir, ".env"), "SECRET=1", "utf-8");
fs.mkdirSync(path.join(publicDir, ".git"));
fs.writeFileSync(path.join(publicDir, ".git", "config"), "x", "utf-8");
const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "dolbom-outside-"));
fs.writeFileSync(path.join(outsideDir, "secret.txt"), "밖의 파일", "utf-8");
fs.symlinkSync(path.join(outsideDir, "secret.txt"), path.join(publicDir, "link.txt"));
fs.symlinkSync(outsideDir, path.join(publicDir, "linkdir"));

const servers = [];
async function start(options) {
  const server = http.createServer(createHandler({ call, content, publicDir, ...options }));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

let base; // 기본 모드(확인 전 자료 숨김)
let dev; // 개발 모드(SHOW_UNVERIFIED=1과 같음)
before(async () => {
  base = await start({});
  dev = await start({ showUnverified: true });
});
after(() => {
  for (const s of servers) s.close();
  fs.rmSync(publicDir, { recursive: true, force: true });
  fs.rmSync(outsideDir, { recursive: true, force: true });
});

const post = (url, body) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

// fetch는 경로의 ..을 정리해 버리므로 원문 경로를 그대로 보낼 때 쓴다.
function rawGet(url, rawPath) {
  const { hostname, port } = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname, port, path: rawPath, method: "GET" }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    });
    req.on("error", reject);
    req.end();
  });
}

// 지금은 두 사람이 확인한 자료가 1개뿐이라 기본 모드에서는 카드가 거의 숨겨진다.
// 그래서 이 테스트는 showUnverified: true로 만든 handler로 한다.
test("키 없이도 할 일 목록이 나온다(개발 모드 handler)", async () => {
  const res = await post(`${dev}/api/task/pick-cards`, fallInput);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = await res.json();
  assert.equal(body.usedAi, false);
  assert.ok(body.value.items.length >= 3);
  const ids = new Set(content.cards.map((c) => c.id));
  for (const item of body.value.items) assert.ok(ids.has(item.card_id), item.card_id);
});

test("없는 자리는 404", async () => {
  const res = await post(`${base}/api/task/nope`, {});
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: "not_found" });
});

test("자리 이름으로 경로를 조작할 수 없다", async () => {
  const res = await post(`${base}/api/task/%2e%2e%2fcommon`, {});
  assert.equal(res.status, 404);
});

test("너무 큰 본문은 413", async () => {
  const res = await post(`${base}/api/task/pick-cards`, JSON.stringify({ worry: "가".repeat(12 * 1024) }));
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { error: "too_large" });
});

test("깨진 JSON은 400", async () => {
  const res = await post(`${base}/api/task/pick-cards`, "{");
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "bad_json" });
});

test("JSON 객체가 아닌 본문은 400", async () => {
  for (const body of ["[]", "null", "3"]) {
    const res = await post(`${base}/api/task/pick-cards`, body);
    assert.equal(res.status, 400, body);
  }
});

test("확인 전 내용은 기본으로 숨긴다", async () => {
  const res = await fetch(`${base}/api/content`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = await res.json();
  const all = await (await fetch(`${dev}/api/content`)).json();
  // 확인이 끝난 것만 오고, 개발 모드보다 적게 온다. 상황은 모두 오되 ready는 확인된 카드 수로 정한다.
  for (const key of ["cards", "qa", "methods", "sources"]) {
    assert.ok(body[key].every((x) => x.verified), key);
  }
  assert.ok(body.qa.length < all.qa.length);
  assert.equal(body.situations.length, all.situations.length);
  assert.deepEqual(
    body.situations.filter((s) => s.ready).map((s) => s.id),
    visibleContent(content).situations.filter((s) => s.ready).map((s) => s.id)
  );
});

test("개발 모드에서는 보인다", async () => {
  const body = await (await fetch(`${dev}/api/content`)).json();
  assert.ok(body.situations.filter((s) => s.ready).length >= 1);
});

test("허용한 모듈만 내보낸다", async () => {
  const ok = await fetch(`${base}/src/rules.mjs`);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("content-type"), /^text\/javascript/);
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await rawGet(base, "/src/../server.mjs"), 404);
  assert.equal(await rawGet(base, "/src/%2e%2e/server.mjs"), 404);
  assert.equal((await fetch(`${base}/src/content.mjs`)).status, 404);
});

test("public의 파일을 내보낸다", async () => {
  const index = await fetch(`${base}/`);
  assert.equal(index.status, 200);
  assert.match(index.headers.get("content-type"), /^text\/html/);
  assert.match(await index.text(), /돌봄수첩/);
  const css = await fetch(`${base}/app.css`);
  assert.equal(css.status, 200);
  assert.match(css.headers.get("content-type"), /^text\/css/);
  assert.equal((await fetch(`${base}/missing.js`)).status, 404);
});

test("글꼴 파일은 font/woff로 내보낸다", async () => {
  const res = await fetch(`${base}/fonts/x.woff`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "font/woff");
});

test("HTML에는 CSP를, 모든 응답에는 Referrer-Policy를 붙인다", async () => {
  const index = await fetch(`${base}/`);
  assert.match(index.headers.get("content-security-policy"), /default-src 'self'/);
  assert.match(index.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(index.headers.get("referrer-policy"), "no-referrer");
  const css = await fetch(`${base}/app.css`);
  assert.equal(css.headers.get("content-security-policy"), null);
  assert.equal(css.headers.get("referrer-policy"), "no-referrer");
  assert.equal((await fetch(`${base}/nope`)).headers.get("referrer-policy"), "no-referrer");
  assert.equal((await fetch(`${base}/api/content`)).headers.get("referrer-policy"), "no-referrer");
});

test("점 파일과 점 폴더는 내보내지 않는다", async () => {
  assert.equal((await fetch(`${base}/.env`)).status, 404);
  assert.equal((await fetch(`${base}/.git/config`)).status, 404);
  assert.equal(await rawGet(base, "/%2eenv"), 404);
});

test("심볼릭 링크는 내보내지 않는다", async () => {
  assert.equal((await fetch(`${base}/link.txt`)).status, 404);
  assert.equal((await fetch(`${base}/linkdir/secret.txt`)).status, 404);
});

test("public 밖의 파일은 내보내지 않는다", async () => {
  assert.equal(await rawGet(base, "/../package.json"), 404);
  assert.equal(await rawGet(base, "/%2e%2e/package.json"), 404);
  assert.equal(await rawGet(base, "/%2e%2e%2fpackage.json"), 404);
});

test("public 폴더가 없어도 API는 돈다", async () => {
  const url = await start({ publicDir: path.join(publicDir, "없는-폴더") });
  assert.equal((await fetch(`${url}/`)).status, 404);
  assert.equal((await fetch(`${url}/api/content`)).status, 200);
});

test("허용하지 않는 메서드는 405", async () => {
  const del = await fetch(`${base}/api/content`, { method: "DELETE" });
  assert.equal(del.status, 405);
  assert.deepEqual(await del.json(), { error: "method_not_allowed" });
  assert.equal((await fetch(`${base}/api/task/pick-cards`)).status, 405);
  assert.equal((await post(`${base}/api/content`, {})).status, 405);
});

// console.log/error/warn/info로 나가는 글을 모두 가로챈다.
// process.stdout은 가로채지 않는다. node:test가 결과를 보고하는 통로라 테스트 결과가 섞인다.
async function capture(fn) {
  const printed = [];
  const names = ["log", "error", "warn", "info"];
  const saved = Object.fromEntries(names.map((n) => [n, console[n]]));
  for (const n of names) console[n] = (...args) => printed.push(args.map(String).join(" "));
  try {
    await fn();
  } finally {
    Object.assign(console, saved);
  }
  return printed;
}

test("모양이 틀린 입력에도 대체 값을 돌려준다", async () => {
  const cases = [
    ["summary", { answered: "x", followups: [null, 1], worry: 3 }],
    ["answer", { qaId: {}, answers: [1] }],
    ["followups", { situation: {}, answers: "x" }],
    ["medical", { worry: ["x"] }],
    ["pick-cards", { situation: 1, answers: "abc", followups: "x", worry: {}, methodId: [] }]
  ];
  for (const [name, body] of cases) {
    const res = await post(`${dev}/api/task/${name}`, body);
    assert.equal(res.status, 200, name);
    assert.equal((await res.json()).usedAi, false, name);
  }
});

test("로그에 남기지 않는다", async () => {
  const phone = "010-1234-5678";
  // 대체 값이 예외를 던지는 가짜 자리로 handler_error 경로도 지나가게 한다.
  const broken = {
    name: "broken",
    schema: null,
    buildUser: () => "",
    validate: () => null,
    fallback: (input) => {
      throw new TypeError(`대체 값 실패: ${input.worry}`);
    }
  };
  const brokenUrl = await start({ tasks: { broken }, loadPrompt: () => null });
  let brokenRes;
  const printed = await capture(async () => {
    await post(`${dev}/api/task/pick-cards`, { ...fallInput, worry: `엄마 번호 ${phone}` });
    await post(`${dev}/api/task/pick-cards`, `{"worry":"${phone}"`);
    await post(`${dev}/api/task/nope`, { worry: phone });
    await post(`${dev}/api/task/summary`, { answered: phone, worry: phone });
    brokenRes = await post(`${brokenUrl}/api/task/broken`, { worry: phone });
  });
  assert.equal(brokenRes.status, 500);
  assert.deepEqual(await brokenRes.json(), { error: "internal" });
  assert.ok(printed.some((line) => line.includes("handler_error")), "handler_error 경로를 지나야 함");
  assert.ok(printed.every((line) => !line.includes(phone)), printed.join("\n"));
});

test("클라이언트가 중간에 끊으면 아무것도 찍지 않는다", async () => {
  const { hostname, port } = new URL(base);
  const printed = await capture(async () => {
    await new Promise((resolve) => {
      const req = http.request({ hostname, port, path: "/api/task/pick-cards", method: "POST", headers: { "content-length": "1000" } });
      req.on("error", () => {});
      req.write('{"worry":"010-');
      setTimeout(() => {
        req.destroy();
        setTimeout(resolve, 100);
      }, 50);
    });
  });
  assert.deepEqual(printed, []);
});

test("설문 주소는 https일 때만 /api/content에 실린다", async () => {
  const withSurvey = await start({ surveyUrl: "https://forms.gle/x" });
  assert.equal((await (await fetch(`${withSurvey}/api/content`)).json()).surveyUrl, "https://forms.gle/x");
  const bad = await start({ surveyUrl: "javascript:alert(1)" });
  assert.equal("surveyUrl" in (await (await fetch(`${bad}/api/content`)).json()), false);
  assert.equal("surveyUrl" in (await (await fetch(`${base}/api/content`)).json()), false);
});
