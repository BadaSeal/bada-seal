export const IG_API_VERSION = "v23.0";
export const IG_BASE = `https://graph.instagram.com/${IG_API_VERSION}`;
// Tokens from "Facebook Login for Business"/unified login start with "EAA" and use the Facebook Graph host.
export const FB_BASE = `https://graph.facebook.com/${IG_API_VERSION}`;
export const IG_REFRESH_URL = "https://graph.instagram.com/refresh_access_token";

// Only media hosted on our own GitHub Pages site may be published.
export const MEDIA_HOST_PREFIX = "https://badaseal.github.io/bada-seal/";

export const LIMITS = {
  captionChars: 2200,
  hashtags: 30,
  carouselMin: 2,
  carouselMax: 10,
};

export const SERVER_INFO = { name: "bada-seal-insta", version: "0.1.0" };
export const DEFAULT_PROTOCOL_VERSION = "2025-06-18";

export const SITE_URL = "https://badaseal.github.io/bada-seal/";

// Auto private-reply (comment -> DM) settings. Text approved by 승우.
export const AUTO_REPLY = {
  keywords: ["링크", "써볼래", "써볼게", "써보고", "주세요", "link", "어디서"],
  windowDays: 7,
  maxPerRun: 30,
  dmText: (url) => `안녕하세요! bada.seal이에요 🦭\n댓글 남겨줘서 고마워요. 여기서 바로 써볼 수 있어요 👇\n${url}\n\n써보고 느낀 점 알려주면 큰 힘이 돼요!`,
  publicReply: "DM으로 보내드렸어요! 안 왔다면 팔로우 후 다시 \"링크\" 남겨주세요 🦭",
  // bada.seal posts this under every post that has a try link.
  guideComment: "📌 팔로우 후 댓글에 \"링크\"라고 남겨주세요! 바로 써볼 수 있는 링크를 DM으로 보내드려요 🦭",
};
