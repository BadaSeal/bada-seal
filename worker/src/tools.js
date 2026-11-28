import { LIMITS, MEDIA_HOST_PREFIX, SITE_URL, AUTO_REPLY } from "./config.js";
import { IgError } from "./ig.js";
import { readStats } from "./autoreply.js";
import { readHits } from "./hits.js";

const str = (description) => ({ type: "string", description });

export const TOOLS = [
  {
    name: "get_account",
    description: "@bada.seal 계정 정보(아이디, 팔로워 수, 게시물 수), 남은 게시 횟수, 최근 7일 자동 DM 성공/실패 수를 보여줍니다.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "create_post",
    description:
      "게시물 컨테이너를 만듭니다(아직 게시하지 않음). media_urls는 https://badaseal.github.io/bada-seal/ 아래에 공개된 파일이어야 합니다. " +
      "만든 뒤에는 반드시 사용자에게 이미지와 캡션 미리보기를 보여주고, 사용자가 명시적으로 승인한 경우에만 publish_post를 호출하세요.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["image", "carousel", "reel"] },
        media_urls: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 10 },
        caption: str("캡션 (최대 2200자, 해시태그 30개)"),
      },
      required: ["type", "media_urls", "caption"],
    },
  },
  {
    name: "publish_post",
    description: "create_post로 만든 컨테이너를 실제로 게시합니다. 사용자가 미리보기를 보고 승인한 뒤에만 호출하세요.",
    inputSchema: {
      type: "object",
      properties: {
        container_id: str("create_post가 돌려준 id"),
        try_url: str("이 게시물 댓글에 '링크' 키워드가 오면 DM으로 보낼 체험 주소 (https://badaseal.github.io/bada-seal/ 아래). 없으면 사이트 첫 화면"),
      },
      required: ["container_id"],
    },
  },
  {
    name: "add_guide_comment",
    description: "게시물에 bada.seal 이름으로 안내 댓글(\"📌 팔로우 후 댓글에 '링크'라고 남겨주세요…\")을 답니다. publish_post가 try_url과 함께 게시하면 자동으로 달리므로, 예전 게시물에만 씁니다.",
    inputSchema: { type: "object", properties: { media_id: str("게시물 id") }, required: ["media_id"] },
  },
  {
    name: "get_site_stats",
    description: "체험 사이트(badaseal.github.io/bada-seal) 방문 통계: 날짜별 방문자 수, 조회 수, 페이지별 조회, 유입 경로(dm/insta/direct).",
    inputSchema: { type: "object", properties: { days: { type: "integer", minimum: 1, maximum: 30 } } },
  },
  {
    name: "set_post_link",
    description: "이미 올라간 게시물의 자동 DM 링크를 정하거나 바꿉니다. 댓글에 '링크' 같은 키워드가 오면 이 주소가 DM으로 나갑니다.",
    inputSchema: {
      type: "object",
      properties: { media_id: str("게시물 id"), try_url: str("https://badaseal.github.io/bada-seal/ 아래 주소") },
      required: ["media_id", "try_url"],
    },
  },
  {
    name: "list_recent_posts",
    description: "최근 게시물 목록(좋아요·댓글 수, 링크)을 보여줍니다.",
    inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 50 } } },
  },
  {
    name: "get_post_insights",
    description: "게시물 하나의 성과(조회, 도달, 좋아요, 댓글, 저장, 공유)를 보여줍니다.",
    inputSchema: { type: "object", properties: { media_id: str("게시물 id") }, required: ["media_id"] },
  },
  {
    name: "list_comments",
    description: "게시물의 댓글 목록을 보여줍니다.",
    inputSchema: { type: "object", properties: { media_id: str("게시물 id") }, required: ["media_id"] },
  },
  {
    name: "reply_comment",
    description: "댓글에 답글을 답니다. 먼저 사용자에게 답글 초안을 보여주고 승인받은 뒤에만 호출하세요.",
    inputSchema: {
      type: "object",
      properties: { comment_id: str("댓글 id"), text: str("답글 내용") },
      required: ["comment_id", "text"],
    },
  },
  {
    name: "hide_comment",
    description: "댓글을 숨기거나(hidden=true) 다시 보이게(hidden=false) 합니다.",
    inputSchema: {
      type: "object",
      properties: { comment_id: str("댓글 id"), hidden: { type: "boolean" } },
      required: ["comment_id", "hidden"],
    },
  },
];

const text = (t) => ({ content: [{ type: "text", text: t }] });
const fail = (t) => ({ content: [{ type: "text", text: t }], isError: true });
const isVideo = (u) => /\.(mp4|mov)(\?|$)/i.test(u);
const isJpeg = (u) => /\.(jpe?g)(\?|$)/i.test(u);

function validatePost({ type, media_urls, caption }) {
  if (!["image", "carousel", "reel"].includes(type)) return "type은 image, carousel, reel 중 하나여야 해요.";
  if (!Array.isArray(media_urls) || media_urls.length === 0) return "media_urls가 비어 있어요.";
  for (const u of media_urls) {
    if (typeof u !== "string" || !u.startsWith(MEDIA_HOST_PREFIX)) {
      return `미디어는 ${MEDIA_HOST_PREFIX} 아래 주소만 쓸 수 있어요: ${u}`;
    }
  }
  if (type === "carousel" && (media_urls.length < LIMITS.carouselMin || media_urls.length > LIMITS.carouselMax)) {
    return `캐러셀은 ${LIMITS.carouselMin}~${LIMITS.carouselMax}개여야 해요 (지금 ${media_urls.length}개).`;
  }
  if (type !== "carousel" && media_urls.length !== 1) return "image와 reel은 파일 1개만 넣어 주세요.";
  for (const u of media_urls) {
    if (!isVideo(u) && !isJpeg(u)) return `이미지는 JPEG(.jpg)만 올릴 수 있어요: ${u}`;
  }
  if (type === "reel" && !isVideo(media_urls[0])) return "reel은 .mp4 또는 .mov 영상이어야 해요.";
  if (type === "image" && isVideo(media_urls[0])) return "영상은 type을 reel로 해 주세요.";
  if (typeof caption !== "string") return "caption이 필요해요.";
  if (caption.length > LIMITS.captionChars) return `캡션은 ${LIMITS.captionChars}자까지예요 (지금 ${caption.length}자).`;
  const tags = caption.match(/#[^\s#]+/g) || [];
  if (tags.length > LIMITS.hashtags) return `해시태그는 ${LIMITS.hashtags}개까지예요 (지금 ${tags.length}개).`;
  return null;
}

async function checkLive(urls, fetchFn) {
  for (const u of urls) {
    let ok = false;
    try {
      const r = await fetchFn(u, { method: "HEAD" });
      ok = r.ok;
    } catch {
      ok = false;
    }
    if (!ok) return `미디어가 아직 공개되지 않았어요: ${u}\nGitHub Pages 반영까지 1~2분 걸릴 수 있어요. 잠시 뒤 다시 시도해 주세요.`;
  }
  return null;
}

async function quotaLeft(ig) {
  const d = (await ig.publishingLimit()).data?.[0];
  const total = d?.config?.quota_total ?? 100;
  const used = d?.quota_usage ?? 0;
  return { total, used, left: total - used };
}

const handlers = {
  async get_account(_a, { ig, kv }) {
    const me = await ig.me();
    const q = await quotaLeft(ig);
    let dm = "";
    if (kv) {
      const st = await readStats(kv);
      const sent = st.reduce((a, d) => a + d.sent, 0);
      const failed = st.reduce((a, d) => a + d.failed, 0);
      dm = `\n최근 7일 자동 DM: 성공 ${sent} · 실패 ${failed}` +
        `\n(일별) ` + st.map((d) => `${d.date.slice(5)} ${d.sent}/${d.failed}`).join(", ");
    }
    return text(
      `@${me.username} · 팔로워 ${me.followers_count ?? 0}명 · 게시물 ${me.media_count ?? 0}개\n` +
        `24시간 게시 한도: ${q.used}/${q.total} 사용` + dm,
    );
  },

  async create_post(args, { ig, fetch }) {
    const bad = validatePost(args);
    if (bad) return fail(bad);
    const notLive = await checkLive(args.media_urls, fetch);
    if (notLive) return fail(notLive);
    const q = await quotaLeft(ig);
    if (q.left <= 0) return fail(`오늘 게시 한도(${q.total}개)를 다 썼어요. 24시간 뒤에 다시 시도해 주세요.`);

    const { type, media_urls, caption } = args;
    let container;
    if (type === "image") {
      container = await ig.createContainer({ image_url: media_urls[0], caption });
    } else if (type === "reel") {
      container = await ig.createContainer({ media_type: "REELS", video_url: media_urls[0], caption });
    } else {
      const children = [];
      for (const u of media_urls) {
        const child = isVideo(u)
          ? await ig.createContainer({ is_carousel_item: "true", media_type: "VIDEO", video_url: u })
          : await ig.createContainer({ is_carousel_item: "true", image_url: u });
        children.push(child.id);
      }
      container = await ig.createContainer({ media_type: "CAROUSEL", children, caption });
    }
    const st = await ig.containerStatus(container.id);
    return text(
      `컨테이너 생성 완료 (아직 게시 안 됨)\ncontainer_id: ${container.id}\n상태: ${st.status_code ?? "알 수 없음"}\n` +
        `사용자에게 미리보기를 보여주고 승인받은 뒤 publish_post를 호출하세요.`,
    );
  },

  async publish_post({ container_id, try_url }, { ig, kv }) {
    if (!container_id) return fail("container_id가 필요해요.");
    if (try_url && !String(try_url).startsWith(SITE_URL)) return fail(`try_url은 ${SITE_URL} 아래 주소여야 해요.`);
    const st = await ig.containerStatus(container_id);
    if (st.status_code !== "FINISHED") {
      if (st.status_code === "ERROR" || st.status_code === "EXPIRED") {
        return fail(`컨테이너를 게시할 수 없어요 (${st.status_code}). create_post부터 다시 해 주세요.`);
      }
      return fail(`아직 처리 중이에요 (${st.status_code ?? "알 수 없음"}). 영상은 1~2분 걸려요. 잠시 뒤 다시 시도해 주세요.`);
    }
    const pub = await ig.publish(container_id);
    if (try_url && kv) await kv.put(`link:${pub.id}`, try_url);
    let guide = "";
    if (try_url) {
      try {
        await ig.comment(pub.id, AUTO_REPLY.guideComment);
        guide = "\n안내 댓글(팔로우 후 '링크')을 달았어요.";
      } catch (e) {
        guide = "\n안내 댓글을 달지 못했어요. add_guide_comment로 다시 시도해 주세요.";
      }
    }
    const info = await ig.mediaInfo(pub.id);
    return text(
      `게시 완료!\nmedia_id: ${pub.id}\n${info.permalink ?? ""}\n` +
        `자동 DM 링크: ${try_url || SITE_URL}` + guide,
    );
  },

  async add_guide_comment({ media_id }, { ig }) {
    if (!media_id) return fail("media_id가 필요해요.");
    await ig.comment(media_id, AUTO_REPLY.guideComment);
    return text("안내 댓글을 달았어요: " + AUTO_REPLY.guideComment);
  },

  async get_site_stats({ days = 7 }, { kv }) {
    const rows = await readHits(kv, Date.now(), Math.min(Math.max(days, 1), 30));
    const sum = (f) => rows.reduce((a, r) => a + r[f], 0);
    const pages = {};
    const sources = {};
    for (const r of rows) {
      for (const [k, v] of Object.entries(r.pages)) pages[k] = (pages[k] || 0) + v;
      for (const [k, v] of Object.entries(r.sources)) sources[k] = (sources[k] || 0) + v;
    }
    const fmt = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ") || "없음";
    return text(
      `최근 ${rows.length}일: 방문자 ${sum("visitors")}명 · 조회 ${sum("views")}회\n` +
        `페이지별: ${fmt(pages)}\n유입 경로: ${fmt(sources)}\n` +
        `(일별 방문자) ` + rows.map((r) => `${r.date.slice(5)} ${r.visitors}`).join(", "),
    );
  },

  async set_post_link({ media_id, try_url }, { kv }) {
    if (!media_id) return fail("media_id가 필요해요.");
    if (!try_url || !String(try_url).startsWith(SITE_URL)) return fail(`try_url은 ${SITE_URL} 아래 주소여야 해요.`);
    await kv.put(`link:${media_id}`, try_url);
    return text(`게시물 ${media_id}의 자동 DM 링크를 ${try_url}로 정했어요.`);
  },

  async list_recent_posts({ limit = 10 }, { ig }) {
    const r = await ig.listMedia(limit);
    const rows = (r.data || []).map(
      (m) =>
        `- ${m.id} · ${m.media_type} · ♥${m.like_count ?? 0} 💬${m.comments_count ?? 0} · ` +
        `${(m.caption || "").slice(0, 40).replace(/\n/g, " ")} · ${m.permalink}`,
    );
    return text(rows.length ? rows.join("\n") : "게시물이 아직 없어요.");
  },

  async get_post_insights({ media_id }, { ig }) {
    const r = await ig.insights(media_id);
    const rows = (r.data || []).map((m) => `${m.name}: ${m.values?.[0]?.value ?? m.total_value?.value ?? 0}`);
    return text(rows.join("\n") || "성과 데이터가 아직 없어요.");
  },

  async list_comments({ media_id }, { ig }) {
    const r = await ig.listComments(media_id);
    const rows = (r.data || []).map((c) => `- [${c.id}] @${c.username}: ${c.text} (${c.timestamp})`);
    return text(rows.length ? rows.join("\n") : "댓글이 없어요.");
  },

  async reply_comment({ comment_id, text: t }, { ig }) {
    if (!t || !t.trim()) return fail("답글 내용이 비어 있어요.");
    const r = await ig.reply(comment_id, t);
    return text(`답글을 달았어요 (id: ${r.id}).`);
  },

  async hide_comment({ comment_id, hidden }, { ig }) {
    await ig.hide(comment_id, !!hidden);
    return text(hidden ? "댓글을 숨겼어요." : "댓글을 다시 보이게 했어요.");
  },
};

export async function callTool(name, args, ctx) {
  const h = handlers[name];
  if (!h) throw new Error(`Unknown tool: ${name}`);
  try {
    return await h(args || {}, ctx);
  } catch (e) {
    if (e instanceof IgError) return fail(e.userMessage);
    return fail(`오류가 났어요: ${e.message}`);
  }
}
