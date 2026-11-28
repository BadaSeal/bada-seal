import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { recordHit, readHits } from "../src/hits.js";
import { callTool } from "../src/tools.js";
import { fakeKV } from "./helpers.js";

const NOW = Date.parse("2026-11-28T08:00:00Z"); // 17:00 KST

test("recordHit counts views, unique visitors, pages and sources per KST day", async () => {
  const kv = fakeKV();
  await recordHit(kv, { p: "searching-license", s: "dm", u: true }, NOW);
  await recordHit(kv, { p: "searching-license", s: "dm", u: false }, NOW);
  await recordHit(kv, { p: "home", s: "direct", u: true }, NOW);
  const [today] = await readHits(kv, NOW, 1);
  assert.deepEqual(today, {
    date: "2026-11-28",
    views: 3,
    visitors: 2,
    pages: { "searching-license": 2, home: 1 },
    sources: { dm: 2, direct: 1 },
  });
});

test("bad page names and sources are normalized, not stored raw", async () => {
  const kv = fakeKV();
  await recordHit(kv, { p: "<script>", s: "evil", u: true }, NOW);
  const [today] = await readHits(kv, NOW, 1);
  assert.deepEqual(today.pages, { other: 1 });
  assert.deepEqual(today.sources, { direct: 1 });
});

test("POST /hit is public, CORS-enabled and returns 204", async () => {
  const env = { MCP_PATH_SECRET: "x", TOKENS: fakeKV() };
  const res = await worker.fetch(
    new Request("https://w.example/hit", { method: "POST", body: JSON.stringify({ p: "home", s: "insta", u: true }) }),
    env,
  );
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), "https://badaseal.github.io");
  const keys = [...env.TOKENS.store.keys()].filter((k) => k.startsWith("hits:"));
  assert.equal(keys.length, 1);
});

test("OPTIONS /hit preflight is answered", async () => {
  const res = await worker.fetch(new Request("https://w.example/hit", { method: "OPTIONS" }), { TOKENS: fakeKV() });
  assert.equal(res.status, 204);
});

test("get_site_stats summarizes the last days", async () => {
  const kv = fakeKV();
  await recordHit(kv, { p: "searching-license", s: "dm", u: true }, Date.now());
  const r = await callTool("get_site_stats", { days: 7 }, { kv });
  assert.ok(!r.isError, r.content[0].text);
  assert.ok(r.content[0].text.includes("방문자 1명"));
  assert.ok(r.content[0].text.includes("searching-license"));
});
