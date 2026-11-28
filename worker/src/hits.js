// Simple page-view counter for the GitHub Pages site. Stores only counts, no IPs or ids.
// KV is eventually consistent, so simultaneous hits can occasionally be undercounted.

const DAY = 86400000;
const SOURCES = ["dm", "insta", "direct"];
const kstDate = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);

const cleanPage = (p) => (typeof p === "string" && /^[a-z0-9-]{1,40}$/.test(p) ? p : "other");
const cleanSource = (s) => (SOURCES.includes(s) ? s : "direct");

export async function recordHit(kv, { p, s, u }, now = Date.now()) {
  const key = `hits:${kstDate(now)}`;
  const cur = JSON.parse((await kv.get(key)) || '{"views":0,"visitors":0,"pages":{},"sources":{}}');
  const page = cleanPage(p);
  const src = cleanSource(s);
  cur.views++;
  if (u === true) cur.visitors++;
  cur.pages[page] = (cur.pages[page] || 0) + 1;
  cur.sources[src] = (cur.sources[src] || 0) + 1;
  await kv.put(key, JSON.stringify(cur), { expirationTtl: 120 * 86400 });
}

// Newest first.
export async function readHits(kv, now = Date.now(), days = 7) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = kstDate(now - i * DAY);
    const d = JSON.parse((await kv.get(`hits:${date}`)) || '{"views":0,"visitors":0,"pages":{},"sources":{}}');
    out.push({ date, views: d.views, visitors: d.visitors, pages: d.pages, sources: d.sources });
  }
  return out;
}
