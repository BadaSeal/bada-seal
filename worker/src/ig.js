import { IG_BASE, FB_BASE } from "./config.js";

export class IgError extends Error {
  constructor(code, message, userMessage) {
    super(message);
    this.name = "IgError";
    this.code = code;
    this.userMessage = userMessage;
  }
  toString() {
    return `IgError(${this.code}): ${this.userMessage}`;
  }
}

const TOKEN_EXPIRED_MSG = "인스타 토큰이 만료됐거나 잘못됐어요. 토큰을 다시 넣어 주세요.";

function scrub(text, token) {
  const s = String(text ?? "");
  return token ? s.split(token).join("***") : s;
}

export function createIg({ token, fetch, igUserId }) {
  const isFb = typeof token === "string" && token.startsWith("EAA");
  if (isFb && !igUserId) {
    throw new IgError(-2, "missing IG_USER_ID", "IG_USER_ID가 설정되지 않았어요. Cloudflare 변수에 인스타 계정 ID를 넣어 주세요.");
  }
  const base = isFb ? FB_BASE : IG_BASE;
  const self = isFb ? `/${encodeURIComponent(igUserId)}` : "/me";

  async function call(method, path, params = {}) {
    const url = new URL(`${base}${path.replace(/^\/me(?=\/|$)/, self)}`);
    url.searchParams.set("access_token", token);
    const init = { method };
    if (method === "GET") {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
      }
    } else {
      const body = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v === undefined || v === null) continue;
        body.set(k, Array.isArray(v) ? v.join(",") : String(v));
      }
      init.body = body;
      init.headers = { "content-type": "application/x-www-form-urlencoded" };
    }

    let res;
    try {
      res = await fetch(url.toString(), init);
    } catch (e) {
      throw new IgError(-1, "network error", "인스타 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
    let data;
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    if (!res.ok || data.error) {
      const code = data.error?.code ?? res.status;
      const raw = scrub(data.error?.message || `HTTP ${res.status}`, token);
      const userMessage = code === 190 ? TOKEN_EXPIRED_MSG : `인스타 API 오류(${code}): ${raw}`;
      throw new IgError(code, raw, userMessage);
    }
    return data;
  }

  return {
    me: () => call("GET", "/me", { fields: "id,username,followers_count,media_count" }),
    publishingLimit: () =>
      call("GET", "/me/content_publishing_limit", { fields: "config,quota_usage" }),
    createContainer: (params) => call("POST", "/me/media", params),
    containerStatus: (id) => call("GET", `/${encodeURIComponent(id)}`, { fields: "status_code,status" }),
    publish: (creationId) => call("POST", "/me/media_publish", { creation_id: creationId }),
    mediaInfo: (id) => call("GET", `/${encodeURIComponent(id)}`, { fields: "id,permalink,caption,timestamp" }),
    listMedia: (limit = 10) =>
      call("GET", "/me/media", {
        fields: "id,caption,media_type,permalink,timestamp,like_count,comments_count",
        limit,
      }),
    insights: (mediaId) =>
      call("GET", `/${encodeURIComponent(mediaId)}/insights`, {
        metric: "views,reach,likes,comments,saved,shares",
      }),
    listComments: (mediaId) =>
      call("GET", `/${encodeURIComponent(mediaId)}/comments`, { fields: "id,username,text,timestamp" }),
    privateReply: (commentId, text) =>
      call("POST", "/me/messages", {
        recipient: JSON.stringify({ comment_id: commentId }),
        message: JSON.stringify({ text }),
      }),
    comment: (mediaId, text) => call("POST", `/${encodeURIComponent(mediaId)}/comments`, { message: text }),
    reply: (commentId, text) => call("POST", `/${encodeURIComponent(commentId)}/replies`, { message: text }),
    hide: (commentId, hidden) => call("POST", `/${encodeURIComponent(commentId)}`, { hide: hidden ? "true" : "false" }),
  };
}
