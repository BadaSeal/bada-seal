import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOLS, callTool } from "../src/tools.js";
import { createIg } from "../src/ig.js";
import { MEDIA_HOST_PREFIX } from "../src/config.js";
import { fakeFetch, fakeKV } from "./helpers.js";

const M = (n) => `${MEDIA_HOST_PREFIX}media/2026-11-28-intro/${n}`;

// Default IG fake: quota fine, containers FINISHED, media live.
function setup(over = {}) {
  let n = 0;
  const f = fakeFetch((url, init) => {
    const method = init.method || "GET";
    for (const [match, resp] of Object.entries(over)) {
      if (url.includes(match) && (!resp.method || resp.method === method)) return resp;
    }
    if (method === "HEAD") return { status: 200, body: "" };
    if (url.includes("content_publishing_limit")) return { body: { data: [{ quota_usage: 1, config: { quota_total: 100 } }] } };
    if (url.includes("/me/media_publish")) return { body: { id: "MEDIA1" } };
    if (url.includes("/me/media?") && method === "POST") return { body: { id: `C${++n}` } };
    if (url.includes("fields=status_code")) return { body: { status_code: "FINISHED" } };
    if (url.includes("fields=id%2Cpermalink") || url.includes("fields=id,permalink")) return { body: { id: "MEDIA1", permalink: "https://instagram.com/p/xyz" } };
    return { body: {} };
  });
  const ig = createIg({ token: "T", fetch: f });
  const kv = fakeKV();
  return { f, kv, ctx: { ig, fetch: f, kv } };
}

const posts = (f) => f.calls.filter((c) => c.method === "POST" && c.url.includes("/me/media?"));

test("exposes the eight tools", () => {
  assert.deepEqual(TOOLS.map((t) => t.name).sort(), [
    "add_guide_comment", "create_post", "get_account", "get_post_insights", "get_site_stats", "hide_comment",
    "list_comments", "list_recent_posts", "publish_post", "reply_comment", "set_post_link",
  ]);
});

test("validates carousel size and caption limits", async () => {
  const { ctx, f } = setup();
  const one = await callTool("create_post", { type: "carousel", media_urls: [M("1.jpg")], caption: "x" }, ctx);
  assert.ok(one.isError && one.content[0].text.includes("2~10"));
  const eleven = await callTool("create_post", { type: "carousel", media_urls: Array.from({ length: 11 }, (_, i) => M(`${i}.jpg`)), caption: "x" }, ctx);
  assert.ok(eleven.isError);
  const long = await callTool("create_post", { type: "image", media_urls: [M("1.jpg")], caption: "a".repeat(2201) }, ctx);
  assert.ok(long.isError && long.content[0].text.includes("2200"));
  const tags = await callTool("create_post", { type: "image", media_urls: [M("1.jpg")], caption: Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" ") }, ctx);
  assert.ok(tags.isError && tags.content[0].text.includes("30"));
  assert.equal(posts(f).length, 0);
});

test("rejects non-allowed media host", async () => {
  const { ctx, f } = setup();
  const r = await callTool("create_post", { type: "image", media_urls: ["https://evil.com/a.jpg"], caption: "x" }, ctx);
  assert.ok(r.isError);
  assert.equal(f.calls.length, 0);
});

test("rejects media that is not live yet", async () => {
  const { ctx, f } = setup({ "1.jpg": { method: "HEAD", status: 404, body: "" } });
  const r = await callTool("create_post", { type: "image", media_urls: [M("1.jpg")], caption: "x" }, ctx);
  assert.ok(r.isError);
  assert.ok(r.content[0].text.includes("아직 공개되지 않았어요"));
  assert.equal(posts(f).length, 0);
});

test("refuses when quota used up", async () => {
  const { ctx, f } = setup({ content_publishing_limit: { body: { data: [{ quota_usage: 100, config: { quota_total: 100 } }] } } });
  const r = await callTool("create_post", { type: "image", media_urls: [M("1.jpg")], caption: "x" }, ctx);
  assert.ok(r.isError && r.content[0].text.includes("한도"));
  assert.equal(posts(f).length, 0);
});

test("image post creates one container and does not publish", async () => {
  const { ctx, f } = setup();
  const r = await callTool("create_post", { type: "image", media_urls: [M("1.jpg")], caption: "hello" }, ctx);
  assert.ok(!r.isError, r.content[0].text);
  const body = new URLSearchParams(posts(f)[0].body);
  assert.equal(body.get("image_url"), M("1.jpg"));
  assert.equal(body.get("caption"), "hello");
  assert.ok(r.content[0].text.includes("C1"));
  assert.equal(f.calls.filter((c) => c.url.includes("media_publish")).length, 0);
});

test("carousel creates children then parent", async () => {
  const { ctx, f } = setup();
  const r = await callTool("create_post", { type: "carousel", media_urls: [M("1.jpg"), M("2.mp4")], caption: "c" }, ctx);
  assert.ok(!r.isError, r.content[0].text);
  const p = posts(f).map((c) => new URLSearchParams(c.body));
  assert.equal(p.length, 3);
  assert.equal(p[0].get("is_carousel_item"), "true");
  assert.equal(p[0].get("image_url"), M("1.jpg"));
  assert.equal(p[1].get("media_type"), "VIDEO");
  assert.equal(p[1].get("video_url"), M("2.mp4"));
  assert.equal(p[2].get("media_type"), "CAROUSEL");
  assert.equal(p[2].get("children"), "C1,C2");
});

test("reel uses REELS media_type and video_url", async () => {
  const { ctx, f } = setup();
  await callTool("create_post", { type: "reel", media_urls: [M("demo.mp4")], caption: "r" }, ctx);
  const b = new URLSearchParams(posts(f)[0].body);
  assert.equal(b.get("media_type"), "REELS");
  assert.equal(b.get("video_url"), M("demo.mp4"));
});

test("publish waits for FINISHED", async () => {
  const busy = setup({ "fields=status_code": { body: { status_code: "IN_PROGRESS" } } });
  const r1 = await callTool("publish_post", { container_id: "C1" }, busy.ctx);
  assert.ok(r1.isError && r1.content[0].text.includes("처리 중"));
  assert.equal(busy.f.calls.filter((c) => c.url.includes("media_publish")).length, 0);

  const ok = setup();
  const r2 = await callTool("publish_post", { container_id: "C1" }, ok.ctx);
  assert.ok(!r2.isError, r2.content[0].text);
  assert.ok(r2.content[0].text.includes("https://instagram.com/p/xyz"));
  assert.equal(ok.f.calls.filter((c) => c.url.includes("media_publish")).length, 1);
});

test("unknown tool is an error result", async () => {
  const { ctx } = setup();
  await assert.rejects(callTool("nope", {}, ctx), /Unknown tool/);
});

test("IG errors surface as isError with the user message", async () => {
  const { ctx } = setup({ "/comments": { status: 400, body: { error: { code: 190, message: "T expired" } } } });
  const r = await callTool("list_comments", { media_id: "M" }, ctx);
  assert.ok(r.isError);
  assert.ok(r.content[0].text.includes("토큰"));
  assert.ok(!r.content[0].text.includes(" T "));
});

test("rejects non-JPEG images", async () => {
  const { ctx, f } = setup();
  const r = await callTool("create_post", { type: "image", media_urls: [M("1.png")], caption: "x" }, ctx);
  assert.ok(r.isError && r.content[0].text.includes("JPEG"));
  const c = await callTool("create_post", { type: "carousel", media_urls: [M("1.jpg"), M("2.webp")], caption: "x" }, ctx);
  assert.ok(c.isError && c.content[0].text.includes("JPEG"));
  assert.equal(f.calls.length, 0);
});

test("publish stores the try link for auto DMs", async () => {
  const { ctx, kv } = setup();
  const url = "https://badaseal.github.io/bada-seal/try/x/";
  const r = await callTool("publish_post", { container_id: "C1", try_url: url }, ctx);
  assert.ok(!r.isError, r.content[0].text);
  assert.equal(kv.store.get("link:MEDIA1"), url);
});

test("set_post_link rejects outside hosts and saves ours", async () => {
  const { ctx, kv } = setup();
  const bad = await callTool("set_post_link", { media_id: "M", try_url: "https://evil.com" }, ctx);
  assert.ok(bad.isError);
  const ok = await callTool("set_post_link", { media_id: "M", try_url: "https://badaseal.github.io/bada-seal/try/y/" }, ctx);
  assert.ok(!ok.isError);
  assert.equal(kv.store.get("link:M"), "https://badaseal.github.io/bada-seal/try/y/");
});

test("publish with try_url posts the follow-first guide comment", async () => {
  const { ctx, f } = setup();
  await callTool("publish_post", { container_id: "C1", try_url: "https://badaseal.github.io/bada-seal/try/x/" }, ctx);
  const c = f.calls.find((x) => x.url.includes("/MEDIA1/comments") && x.method === "POST");
  assert.ok(c, "guide comment posted");
  assert.ok(new URLSearchParams(c.body).get("message").includes("팔로우 후"));
});

test("publish without try_url (demo only) posts no guide comment", async () => {
  const { ctx, f } = setup();
  await callTool("publish_post", { container_id: "C1" }, ctx);
  assert.equal(f.calls.filter((x) => x.url.includes("/comments") && x.method === "POST").length, 0);
});
