/**
 * Standard Fetch API Router (Stremio / EplayerX Subtitle Addon Protocol)
 * Works unchanged on Cloudflare Workers, Vercel Edge/Node Functions, and Node.js 18+.
 */

import { parseSubtitleRequest, searchXunleiSubtitles } from "./core.js";
import { renderConfigureHtml } from "./ui.js";

export const ADDON_VERSION = "1.0.0";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "*"
};

function jsonResponse(data, status = 200, maxAgeSec = 0) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    ...CORS_HEADERS
  };
  if (maxAgeSec > 0) {
    headers["Cache-Control"] = `public, max-age=${maxAgeSec}`;
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ...CORS_HEADERS
    }
  });
}

export function buildManifest(config = {}) {
  const suffix =
    config.preferLang && config.preferLang !== "bilingual"
      ? ` (${config.preferLang})`
      : "";
  return {
    id: "com.redeasney.xunlei.subtitles",
    version: ADDON_VERSION,
    name: `迅雷字幕${suffix}`,
    description:
      "免登录、免 Token 直连迅雷云端海量 ASS/SRT 字幕库。支持中英文双语匹配、剧集严格防串集、正片时长吻合度打分与双语/ASS 优先排序，原生兼容 EplayerX / Stremio / Omni / Harbor。",
    resources: ["subtitles"],
    types: ["movie", "series", "anime"],
    catalogs: [],
    behaviorHints: {
      configurable: true,
      configurationRequired: false
    }
  };
}

export function parseConfigSegment(rawConfig) {
  const cfg = {
    preferFormat: "ass_first",
    preferLang: "bilingual",
    strictEpisodeFilter: true,
    maxResults: 30
  };
  if (!rawConfig) return cfg;

  let decoded = rawConfig;
  try {
    decoded = decodeURIComponent(rawConfig);
  } catch {
    // ignore
  }
  const params = new URLSearchParams(decoded);
  if (params.get("fmt")) cfg.preferFormat = params.get("fmt");
  if (params.get("lang")) cfg.preferLang = params.get("lang");
  if (params.get("strict") !== null) {
    cfg.strictEpisodeFilter = params.get("strict") !== "0" && params.get("strict") !== "false";
  }
  if (params.get("limit")) {
    const n = Number(params.get("limit"));
    if (Number.isFinite(n) && n >= 5 && n <= 80) cfg.maxResults = n;
  }
  return cfg;
}

/**
 * Universal Fetch API entrypoint: `(request, env) => Promise<Response>`
 */
export async function handleRequest(request, env = {}) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ error: "Method Not Allowed" }, 405);
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  // 1. Landing & configuration page
  if (path === "/" || path === "/configure") {
    return htmlResponse(renderConfigureHtml(url.origin));
  }

  // 2. Health check
  if (path === "/health") {
    return jsonResponse({ status: "ok", addon: "xunlei-subtitles", version: ADDON_VERSION });
  }

  // 3. Manifest routes: `/manifest.json` or `/:config/manifest.json`
  if (path === "/manifest.json") {
    return jsonResponse(buildManifest(), 200, 3600);
  }
  const cfgManifest = path.match(/^\/([^/]+)\/manifest\.json$/);
  if (cfgManifest) {
    return jsonResponse(buildManifest(parseConfigSegment(cfgManifest[1])), 200, 3600);
  }

  // 4. Subtitle routes:
  //    `/subtitles/:type/:id.json`
  //    `/subtitles/:type/:id/:extra.json`
  //    `/:config/subtitles/:type/:id.json`
  //    `/:config/subtitles/:type/:id/:extra.json`
  let configStr = "";
  let mediaType = "";
  let idStr = "";
  let extraStr = "";

  const mDirect = path.match(/^\/subtitles\/([^/]+)\/([^/]+?)(?:\/(.+))?\.json$/);
  const mConfig = !mDirect ? path.match(/^\/([^/]+)\/subtitles\/([^/]+)\/([^/]+?)(?:\/(.+))?\.json$/) : null;

  if (mDirect) {
    mediaType = mDirect[1];
    idStr = mDirect[2];
    extraStr = mDirect[3] || "";
  } else if (mConfig) {
    configStr = mConfig[1];
    mediaType = mConfig[2];
    idStr = mConfig[3];
    extraStr = mConfig[4] || "";
  } else {
    return jsonResponse({ error: "Not Found", hint: "Try /manifest.json or /configure" }, 404);
  }

  // Also merge any query string overrides (`?filename=...&keyword=...`)
  const qs = url.search ? url.search.slice(1) : "";
  const combinedExtra = [extraStr, qs].filter(Boolean).join("&");

  const config = parseConfigSegment(configStr);
  const reqInfo = parseSubtitleRequest(mediaType, idStr, combinedExtra);
  const tmdbApiKey = (env && env.TMDB_API_KEY) || "";

  try {
    const result = await searchXunleiSubtitles(reqInfo, {
      ...config,
      tmdbApiKey
    });
    return jsonResponse({ subtitles: result.subtitles }, 200, 300);
  } catch (err) {
    return jsonResponse(
      { subtitles: [], error: err && err.message ? err.message : "Upstream error" },
      200
    );
  }
}
