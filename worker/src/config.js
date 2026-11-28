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
