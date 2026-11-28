import { AUTO_REPLY, SITE_URL } from "./config.js";

const DAY = 86400000;
const norm = (t) => String(t || "").toLowerCase().replace(/\s+/g, "");

export function matchesKeyword(text) {
  const n = norm(text);
  return AUTO_REPLY.keywords.some((k) => n.includes(norm(k)));
}

// Scans recent posts' comments; for keyword comments sends a private reply (DM)
// with the post's try link, then a public reply. Each comment is handled once.
const kstDate = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);

async function bumpStat(kv, now, field) {
  const key = `stats:${kstDate(now)}`;
  const cur = JSON.parse((await kv.get(key)) || "{}");
  cur[field] = (cur[field] || 0) + 1;
  await kv.put(key, JSON.stringify(cur), { expirationTtl: 40 * 86400 });
}

// Returns [{ date, sent, failed }] for the last `days` KST days, newest first.
export async function readStats(kv, now = Date.now(), days = 7) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = kstDate(now - i * DAY);
    const s = JSON.parse((await kv.get(`stats:${date}`)) || "{}");
    out.push({ date, sent: s.sent || 0, failed: s.failed || 0 });
  }
  return out;
}

export async function runAutoReply({ ig, kv, now = Date.now() }) {
  const result = { scanned: 0, sent: 0, failed: 0 };
  const me = await ig.me();
  const media = (await ig.listMedia(10)).data || [];
  const cutoff = now - AUTO_REPLY.windowDays * DAY;

  for (const m of media) {
    if (Date.parse(m.timestamp) < cutoff) continue;
    const comments = (await ig.listComments(m.id)).data || [];
    for (const c of comments) {
      if (result.sent + result.failed >= AUTO_REPLY.maxPerRun) return result;
      result.scanned++;
      if (c.username === me.username) continue;
      if (!matchesKeyword(c.text)) continue;
      if (await kv.get(`done:${c.id}`)) continue;
      const markDone = () => kv.put(`done:${c.id}`, "1", { expirationTtl: 10 * 86400 });
      if (Date.parse(c.timestamp) < cutoff) {
        await markDone();
        continue;
      }
      const base = (await kv.get(`link:${m.id}`)) || SITE_URL;
      const link = base + (base.includes("?") ? "&" : "?") + "src=dm";
      try {
        await ig.privateReply(c.id, AUTO_REPLY.dmText(link));
      } catch (e) {
        result.failed++;
        await markDone();
        await bumpStat(kv, now, "failed");
        console.log(`auto DM failed for comment ${c.id}: ${e.code ?? ""}`);
        continue;
      }
      await markDone();
      result.sent++;
      await bumpStat(kv, now, "sent");
      try {
        await ig.reply(c.id, AUTO_REPLY.publicReply);
      } catch (e) {
        console.log(`public reply failed for comment ${c.id}: ${e.code ?? ""}`);
      }
    }
  }
  return result;
}
