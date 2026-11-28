import { test } from "node:test";
import assert from "node:assert/strict";
import { createIg, IgError } from "../src/ig.js";
import { IG_BASE, FB_BASE } from "../src/config.js";
import { fakeFetch } from "./helpers.js";

const TOKEN = "SECRETTOKEN123";

test("me() calls /me with fields and token", async () => {
  const f = fakeFetch(() => ({ body: { username: "bada.seal" } }));
  const ig = createIg({ token: TOKEN, fetch: f });
  const r = await ig.me();
  assert.equal(r.username, "bada.seal");
  const u = new URL(f.calls[0].url);
  assert.equal(u.origin + u.pathname, `${IG_BASE}/me`);
  assert.equal(u.searchParams.get("fields"), "id,username,followers_count,media_count");
  assert.equal(u.searchParams.get("access_token"), TOKEN);
});

test("createContainer posts form body, joins children", async () => {
  const f = fakeFetch(() => ({ body: { id: "C9" } }));
  const ig = createIg({ token: TOKEN, fetch: f });
  const r = await ig.createContainer({ media_type: "CAROUSEL", children: ["a", "b"], caption: "hi" });
  assert.equal(r.id, "C9");
  const c = f.calls[0];
  assert.equal(c.method, "POST");
  assert.ok(c.url.startsWith(`${IG_BASE}/me/media?`));
  const body = new URLSearchParams(c.body);
  assert.equal(body.get("children"), "a,b");
  assert.equal(body.get("media_type"), "CAROUSEL");
  assert.equal(body.get("caption"), "hi");
});

test("publish posts creation_id to media_publish", async () => {
  const f = fakeFetch(() => ({ body: { id: "M1" } }));
  const ig = createIg({ token: TOKEN, fetch: f });
  await ig.publish("C1");
  assert.ok(f.calls[0].url.startsWith(`${IG_BASE}/me/media_publish?`));
  assert.equal(new URLSearchParams(f.calls[0].body).get("creation_id"), "C1");
});

test("maps OAuth error 190 without leaking token", async () => {
  const f = fakeFetch(() => ({ status: 400, body: { error: { code: 190, message: `bad token ${TOKEN}` } } }));
  const ig = createIg({ token: TOKEN, fetch: f });
  await assert.rejects(ig.me(), (err) => {
    assert.ok(err instanceof IgError);
    assert.equal(err.code, 190);
    assert.equal(err.userMessage, "인스타 토큰이 만료됐거나 잘못됐어요. 토큰을 다시 넣어 주세요.");
    assert.ok(!String(err).includes(TOKEN));
    assert.ok(!err.message.includes(TOKEN));
    assert.ok(!err.userMessage.includes(TOKEN));
    return true;
  });
});

test("other API errors carry a sanitized userMessage", async () => {
  const f = fakeFetch(() => ({ status: 400, body: { error: { code: 100, message: `Invalid parameter ${TOKEN}` } } }));
  const ig = createIg({ token: TOKEN, fetch: f });
  await assert.rejects(ig.listComments("X"), (err) => {
    assert.equal(err.code, 100);
    assert.ok(err.userMessage.includes("Invalid parameter"));
    assert.ok(!err.userMessage.includes(TOKEN));
    return true;
  });
});

test("EAA tokens use graph.facebook.com and the IG user id", async () => {
  const f = fakeFetch(() => ({ body: { id: "C1" } }));
  const ig = createIg({ token: "EAAxyz", igUserId: "1784", fetch: f });
  await ig.me();
  await ig.createContainer({ image_url: "u" });
  await ig.publish("C1");
  await ig.publishingLimit();
  assert.ok(f.calls[0].url.startsWith(`${FB_BASE}/1784?`));
  assert.ok(f.calls[1].url.startsWith(`${FB_BASE}/1784/media?`));
  assert.ok(f.calls[2].url.startsWith(`${FB_BASE}/1784/media_publish?`));
  assert.ok(f.calls[3].url.startsWith(`${FB_BASE}/1784/content_publishing_limit?`));
});

test("EAA token without IG user id fails with a clear message", () => {
  assert.throws(() => createIg({ token: "EAAxyz", fetch: fakeFetch(() => ({})) }), /IG_USER_ID/);
});
