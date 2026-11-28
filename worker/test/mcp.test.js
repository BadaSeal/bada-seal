import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { safeEqual } from "../src/index.js";
import { fakeKV } from "./helpers.js";

const SECRET = "s3cret-path-value";
const env = () => ({ MCP_PATH_SECRET: SECRET, TOKENS: fakeKV({ ig_token: "T" }) });
const rpc = (body, path = `/mcp/${SECRET}`, method = "POST") =>
  new Request(`https://w.example${path}`, {
    method,
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });

test("initialize echoes protocol version and advertises tools", async () => {
  const res = await worker.fetch(rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }), env());
  const j = await res.json();
  assert.equal(j.id, 1);
  assert.equal(j.result.protocolVersion, "2025-03-26");
  assert.ok(j.result.capabilities.tools);
  assert.equal(j.result.serverInfo.name, "bada-seal-insta");
});

test("initialize without version uses default", async () => {
  const res = await worker.fetch(rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }), env());
  assert.equal((await res.json()).result.protocolVersion, "2025-06-18");
});

test("tools/list returns eleven tools", async () => {
  const res = await worker.fetch(rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }), env());
  assert.equal((await res.json()).result.tools.length, 11);
});

test("unknown tool is JSON-RPC -32602", async () => {
  const res = await worker.fetch(rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "nope", arguments: {} } }), env());
  assert.equal((await res.json()).error.code, -32602);
});

test("unknown method is -32601", async () => {
  const res = await worker.fetch(rpc({ jsonrpc: "2.0", id: 4, method: "foo/bar" }), env());
  assert.equal((await res.json()).error.code, -32601);
});

test("ping returns empty result", async () => {
  const res = await worker.fetch(rpc({ jsonrpc: "2.0", id: 5, method: "ping" }), env());
  assert.deepEqual((await res.json()).result, {});
});

test("notifications get 202 with no body", async () => {
  const res = await worker.fetch(rpc({ jsonrpc: "2.0", method: "notifications/initialized" }), env());
  assert.equal(res.status, 202);
  assert.equal(await res.text(), "");
});

test("bad JSON is a parse error", async () => {
  const req = new Request(`https://w.example/mcp/${SECRET}`, { method: "POST", body: "{nope" });
  const res = await worker.fetch(req, env());
  assert.equal((await res.json()).error.code, -32700);
});

test("wrong secret, root path, and GET are rejected", async () => {
  assert.equal((await worker.fetch(rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, "/mcp/wrong"), env())).status, 404);
  assert.equal((await worker.fetch(rpc({}, "/", "GET"), env())).status, 404);
  assert.equal((await worker.fetch(rpc({}, `/mcp/${SECRET}`, "GET"), env())).status, 405);
});

test("missing MCP_PATH_SECRET rejects everything", async () => {
  const e = { TOKENS: fakeKV() };
  assert.equal((await worker.fetch(rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, "/mcp/undefined"), e)).status, 404);
  assert.equal((await worker.fetch(rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, "/mcp/"), e)).status, 404);
});

test("safeEqual", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual("", ""), false);
});

test("scheduled: 5-minute cron runs auto reply, Monday cron refreshes token", async () => {
  const seen = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    if (String(url).includes("refresh_access_token")) return new Response(JSON.stringify({ access_token: "N", expires_in: 86400 }));
    if (String(url).includes("/media?")) return new Response(JSON.stringify({ data: [] }));
    return new Response(JSON.stringify({ id: "1", username: "bada.seal" }));
  };
  try {
    const waits = [];
    const ctx = { waitUntil: (p) => waits.push(p) };
    const e = { MCP_PATH_SECRET: SECRET, TOKENS: fakeKV({ ig_token: "T" }) };
    await worker.scheduled({ cron: "*/5 * * * *" }, e, ctx);
    await Promise.all(waits);
    assert.ok(seen.some((u) => u.includes("/me/media?")));
    assert.ok(!seen.some((u) => u.includes("refresh_access_token")));
    seen.length = 0;
    await worker.scheduled({ cron: "0 3 * * 1" }, e, ctx);
    await Promise.all(waits);
    assert.ok(seen.some((u) => u.includes("refresh_access_token")));
  } finally {
    globalThis.fetch = orig;
  }
});
