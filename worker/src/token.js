import { IG_REFRESH_URL } from "./config.js";

const KEY = "ig_token";

export async function getToken(env) {
  const stored = await env.TOKENS.get(KEY);
  if (stored) return stored;
  if (env.IG_TOKEN) {
    await env.TOKENS.put(KEY, env.IG_TOKEN);
    return env.IG_TOKEN;
  }
  throw new Error("토큰이 아직 없어요. Cloudflare에 IG_TOKEN을 넣어 주세요.");
}

export async function refreshToken(env, fetchFn = fetch) {
  const current = await getToken(env);
  // Facebook-login tokens (system user) do not expire and have no refresh endpoint.
  if (current.startsWith("EAA")) return { expiresInDays: null, skipped: true };
  const url = new URL(IG_REFRESH_URL);
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", current);
  const res = await fetchFn(url.toString());
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const code = data.error?.code ?? res.status;
    throw new Error(`토큰 갱신 실패 (코드 ${code})`);
  }
  await env.TOKENS.put(KEY, data.access_token);
  return { expiresInDays: Math.round((data.expires_in || 0) / 86400) };
}
