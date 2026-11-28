import { handleMessage } from "./mcp.js";
import { createIg } from "./ig.js";
import { getToken, refreshToken } from "./token.js";
import { runAutoReply } from "./autoreply.js";
import { recordHit } from "./hits.js";

export const REFRESH_CRON = "0 3 * * 1";

// Constant-time comparison; empty strings never match.
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length === 0) return false;
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const CORS = {
  "access-control-allow-origin": "https://badaseal.github.io",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

async function handleHit(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return new Response(null, { status: 405, headers: CORS });
  try {
    const raw = await request.text();
    const body = raw.length < 500 ? JSON.parse(raw) : {};
    await recordHit(env.TOKENS, body);
  } catch {
    // counting is best-effort
  }
  return new Response(null, { status: 204, headers: CORS });
}

const notFound = () => new Response("Not found", { status: 404 });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/hit") return handleHit(request, env);
    const m = url.pathname.match(/^\/mcp\/([^/]+)\/?$/);
    let given = "";
    try {
      given = m ? decodeURIComponent(m[1]) : "";
    } catch {
      return notFound();
    }
    if (!safeEqual(given, env.MCP_PATH_SECRET || "")) return notFound();
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }

    const makeCtx = async () => ({ ig: createIg({ token: await getToken(env), igUserId: env.IG_USER_ID, fetch }), fetch, kv: env.TOKENS });

    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((msg) => handleMessage(msg, makeCtx)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202 });
    }
    const out = await handleMessage(body, makeCtx);
    return out ? json(out) : new Response(null, { status: 202 });
  },

  async scheduled(event, env, ctx) {
    if (event.cron === REFRESH_CRON) {
      ctx.waitUntil(refreshToken(env).catch((e) => console.log(`token refresh failed: ${e.message}`)));
      return;
    }
    ctx.waitUntil(
      (async () => {
        const ig = createIg({ token: await getToken(env), igUserId: env.IG_USER_ID, fetch });
        const r = await runAutoReply({ ig, kv: env.TOKENS });
        if (r.sent || r.failed) console.log(`auto reply: sent ${r.sent}, failed ${r.failed}`);
      })().catch((e) => console.log(`auto reply run failed: ${e.userMessage || e.message}`)),
    );
  },
};
