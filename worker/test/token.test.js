import { test } from "node:test";
import assert from "node:assert/strict";
import { getToken, refreshToken } from "../src/token.js";
import { IG_REFRESH_URL } from "../src/config.js";
import { fakeFetch, fakeKV } from "./helpers.js";

test("seeds KV from IG_TOKEN when KV is empty", async () => {
  const env = { TOKENS: fakeKV(), IG_TOKEN: "seed" };
  assert.equal(await getToken(env), "seed");
  assert.equal(env.TOKENS.store.get("ig_token"), "seed");
});

test("KV token wins over the seed", async () => {
  const env = { TOKENS: fakeKV({ ig_token: "fresh" }), IG_TOKEN: "seed" };
  assert.equal(await getToken(env), "fresh");
});

test("throws a Korean message when no token at all", async () => {
  const env = { TOKENS: fakeKV() };
  await assert.rejects(getToken(env), /토큰이 아직 없어요/);
});

test("refresh stores the new token and reports days", async () => {
  const env = { TOKENS: fakeKV({ ig_token: "old" }) };
  const f = fakeFetch(() => ({ body: { access_token: "new", expires_in: 5184000 } }));
  const r = await refreshToken(env, f);
  assert.equal(r.expiresInDays, 60);
  assert.equal(env.TOKENS.store.get("ig_token"), "new");
  const u = new URL(f.calls[0].url);
  assert.equal(u.origin + u.pathname, IG_REFRESH_URL);
  assert.equal(u.searchParams.get("grant_type"), "ig_refresh_token");
  assert.equal(u.searchParams.get("access_token"), "old");
});

test("failed refresh keeps the old token", async () => {
  const env = { TOKENS: fakeKV({ ig_token: "old" }) };
  const f = fakeFetch(() => ({ status: 400, body: { error: { code: 190, message: "x old" } } }));
  await assert.rejects(refreshToken(env, f), (e) => !String(e.message).includes("old"));
  assert.equal(env.TOKENS.store.get("ig_token"), "old");
});

test("refresh is skipped for non-expiring EAA tokens", async () => {
  const env = { TOKENS: fakeKV({ ig_token: "EAAabc" }) };
  const f = fakeFetch(() => ({ body: {} }));
  const r = await refreshToken(env, f);
  assert.equal(r.skipped, true);
  assert.equal(f.calls.length, 0);
});
