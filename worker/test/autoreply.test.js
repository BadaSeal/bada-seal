import { test } from "node:test";
import assert from "node:assert/strict";
import { runAutoReply, matchesKeyword, readStats } from "../src/autoreply.js";
import { createIg } from "../src/ig.js";
import { AUTO_REPLY } from "../src/config.js";
import { fakeFetch, fakeKV } from "./helpers.js";

const NOW = Date.parse("2026-11-28T05:00:00Z");

function setup({ comments, mediaTime = "2026-11-27T05:00:00+0000", failDm = false } = {}) {
  const f = fakeFetch((url, init) => {
    const m = init.method || "GET";
    if (url.includes("/me?") || /\/1784\?/.test(url)) return { body: { id: "1784", username: "bada.seal" } };
    if (url.includes("/media?") && m === "GET") return { body: { data: [{ id: "M1", timestamp: mediaTime }] } };
    if (url.includes("/M1/comments")) return { body: { data: comments } };
    if (url.includes("/messages")) return failDm ? { status: 400, body: { error: { code: 10, message: "outside window" } } } : { body: { message_id: "dm1" } };
    if (url.includes("/replies")) return { body: { id: "r1" } };
    return { body: {} };
  });
  const ig = createIg({ token: "T", fetch: f });
  const kv = fakeKV({ "link:M1": "https://badaseal.github.io/bada-seal/try/searching-license/" });
  return { f, ig, kv };
}

const dms = (f) => f.calls.filter((c) => c.url.includes("/messages"));
const replies = (f) => f.calls.filter((c) => c.url.includes("/replies"));

test("keyword matching ignores spaces and case", () => {
  assert.ok(matchesKeyword("링크 주세요!"));
  assert.ok(matchesKeyword("LINK pls"));
  assert.ok(matchesKeyword("써 볼래요"));
  assert.ok(!matchesKeyword("멋져요"));
});

test("keyword comment gets a private reply with the post's link and a public reply", async () => {
  const { f, ig, kv } = setup({ comments: [{ id: "c1", username: "kim", text: "링크요", timestamp: "2026-11-28T04:00:00+0000" }] });
  const r = await runAutoReply({ ig, kv, now: NOW });
  assert.equal(r.sent, 1);
  const body = new URLSearchParams(dms(f)[0].body);
  assert.deepEqual(JSON.parse(body.get("recipient")), { comment_id: "c1" });
  assert.ok(JSON.parse(body.get("message")).text.includes("https://badaseal.github.io/bada-seal/try/searching-license/"));
  assert.equal(new URLSearchParams(replies(f)[0].body).get("message"), AUTO_REPLY.publicReply);
  assert.equal(kv.store.get("done:c1"), "1");
});

test("non-keyword, own, and already-handled comments are skipped", async () => {
  const { f, ig, kv } = setup({
    comments: [
      { id: "c2", username: "lee", text: "멋져요", timestamp: "2026-11-28T04:00:00+0000" },
      { id: "c3", username: "bada.seal", text: "링크는 프로필에!", timestamp: "2026-11-28T04:00:00+0000" },
      { id: "c4", username: "park", text: "링크", timestamp: "2026-11-28T04:00:00+0000" },
    ],
  });
  kv.store.set("done:c4", "1");
  const r = await runAutoReply({ ig, kv, now: NOW });
  assert.equal(r.sent, 0);
  assert.equal(dms(f).length, 0);
  assert.equal(replies(f).length, 0);
});

test("posts older than 7 days are not scanned", async () => {
  const { f, ig, kv } = setup({ mediaTime: "2026-11-10T00:00:00+0000", comments: [{ id: "c5", username: "a", text: "링크", timestamp: "2026-11-10T01:00:00+0000" }] });
  await runAutoReply({ ig, kv, now: NOW });
  assert.equal(f.calls.filter((c) => c.url.includes("/comments")).length, 0);
});

test("comments older than 7 days are marked done without sending", async () => {
  const { f, ig, kv } = setup({ comments: [{ id: "c6", username: "a", text: "링크", timestamp: "2026-11-20T00:00:00+0000" }] });
  await runAutoReply({ ig, kv, now: NOW });
  assert.equal(dms(f).length, 0);
  assert.equal(kv.store.get("done:c6"), "1");
});

test("a failed DM is marked done and skips the public reply", async () => {
  const { f, ig, kv } = setup({ failDm: true, comments: [{ id: "c7", username: "a", text: "링크", timestamp: "2026-11-28T04:00:00+0000" }] });
  const r = await runAutoReply({ ig, kv, now: NOW });
  assert.equal(r.failed, 1);
  assert.equal(replies(f).length, 0);
  assert.equal(kv.store.get("done:c7"), "1");
});

test("posts without a saved link fall back to the site root", async () => {
  const { f, ig, kv } = setup({ comments: [{ id: "c8", username: "a", text: "링크", timestamp: "2026-11-28T04:00:00+0000" }] });
  kv.store.delete("link:M1");
  await runAutoReply({ ig, kv, now: NOW });
  const msg = JSON.parse(new URLSearchParams(dms(f)[0].body).get("message")).text;
  assert.ok(msg.includes("https://badaseal.github.io/bada-seal/"));
});

test("sent and failed DMs are counted per KST day", async () => {
  const ok = setup({ comments: [{ id: "s1", username: "a", text: "링크", timestamp: "2026-11-28T04:00:00+0000" }] });
  await runAutoReply({ ig: ok.ig, kv: ok.kv, now: NOW });
  const bad = setup({ failDm: true, comments: [{ id: "s2", username: "a", text: "링크", timestamp: "2026-11-28T04:00:00+0000" }] });
  bad.kv.store.set("stats:2026-11-28", ok.kv.store.get("stats:2026-11-28"));
  await runAutoReply({ ig: bad.ig, kv: bad.kv, now: NOW });
  const stats = await readStats(bad.kv, NOW, 2);
  assert.deepEqual(stats[0], { date: "2026-11-28", sent: 1, failed: 1 });
  assert.deepEqual(stats[1], { date: "2026-11-27", sent: 0, failed: 0 });
});
