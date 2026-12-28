/**
 * Xunlei Subtitle Engine (Core)
 * Pure standard Fetch API — zero npm dependencies, runs identically on
 * Cloudflare Workers, Vercel Serverless Functions, Node.js 18+, and Deno.
 */

export const XUNLEI_SUB_API = "https://api-shoulei-ssl.xunlei.com/oracle/subtitle";
export const CINEMETA_BASE = "https://v3-cinemeta.strem.io/meta";
export const WIKIDATA_SPARQL = "https://query.wikidata.org/sparql";

const ALLOWED_EXTS = new Set(["ass", "ssa", "srt", "vtt"]);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

function safeStr(v) {
  return v === null || v === undefined ? "" : String(v);
}

function pad2(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num < 0) return "";
  return num < 10 ? "0" + num : String(num);
}

export function formatDurationMs(ms) {
  const totalSec = Math.round((Number(ms) || 0) / 1000);
  if (totalSec <= 0) return "";
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}

export function extractCleanBasename(rawPath) {
  const s = safeStr(rawPath).trim();
  if (!s) return "";
  const noQuery = s.split("?")[0].split("#")[0];
  const parts = noQuery.replace(/\\/g, "/").split("/");
  let last = parts[parts.length - 1] || "";
  try {
    last = decodeURIComponent(last);
  } catch {
    // keep original
  }
  return last
    .replace(/\.\(?cas\)?$/i, "")
    .replace(/\.strm$/i, "")
    .trim();
}

export function stripMediaExtension(name) {
  return safeStr(name)
    .replace(/\.(?:mkv|mp4|m4v|avi|mov|ts|m2ts|webm|flv|wmv|iso|rmvb)$/i, "")
    .trim();
}

async function fetchJson(url, { headers = {}, timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": UA, ...headers },
      signal: controller.signal
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parses a Stremio / EplayerX subtitle resource ID and extra parameters.
 * Supported ID formats:
 *   - tt1300854
 *   - tt0903747:1:2
 *   - tmdb:68721
 *   - tmdb:1396:1:2
 *   - raw title / filename fallback
 */
export function parseSubtitleRequest(mediaType, rawId, rawExtra = "") {
  let idStr = safeStr(rawId).replace(/\.json$/i, "");
  try {
    idStr = decodeURIComponent(idStr);
  } catch {
    // ignore
  }

  let extraStr = safeStr(rawExtra).replace(/\.json$/i, "");
  try {
    extraStr = decodeURIComponent(extraStr);
  } catch {
    // ignore
  }

  const extra = {};
  if (extraStr) {
    for (const part of extraStr.split("&")) {
      const idx = part.indexOf("=");
      if (idx > 0) {
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) extra[k] = v;
      }
    }
  }

  let imdbId = "";
  let tmdbId = "";
  let season = null;
  let episode = null;
  let fallbackTitle = "";

  const imdbMatch = idStr.match(/^(tt\d{5,10})(?::(\d+):(\d+))?$/i);
  const tmdbMatch = idStr.match(/^tmdb:(\d+)(?::(\d+):(\d+))?$/i);

  if (imdbMatch) {
    imdbId = imdbMatch[1].toLowerCase();
    if (imdbMatch[2] !== undefined) season = Number(imdbMatch[2]);
    if (imdbMatch[3] !== undefined) episode = Number(imdbMatch[3]);
  } else if (tmdbMatch) {
    tmdbId = tmdbMatch[1];
    if (tmdbMatch[2] !== undefined) season = Number(tmdbMatch[2]);
    if (tmdbMatch[3] !== undefined) episode = Number(tmdbMatch[3]);
  } else {
    fallbackTitle = idStr.trim();
  }

  const filename = extractCleanBasename(extra.filename || extra.fileName || "");
  if (episode === null && filename) {
    const se = filename.match(/\bS(\d{1,2})\s*E(\d{1,4})\b/i);
    if (se) {
      if (season === null) season = Number(se[1]);
      episode = Number(se[2]);
    } else {
      const ep = filename.match(/(?:\bEP?(\d{1,4})\b|第\s*(\d{1,4})\s*[集话話期])/i);
      if (ep) episode = Number(ep[1] || ep[2]);
    }
  }

  const normalizedType = safeStr(mediaType).toLowerCase();
  const isTv =
    episode !== null ||
    normalizedType === "series" ||
    normalizedType === "tv" ||
    normalizedType === "anime";

  const epTag =
    episode !== null ? `S${pad2(season !== null ? season : 1)}E${pad2(episode)}` : "";

  return {
    mediaType: normalizedType || (isTv ? "series" : "movie"),
    isTv,
    imdbId,
    tmdbId,
    season,
    episode,
    epTag,
    filename,
    keyword: safeStr(extra.keyword || extra.query || "").trim(),
    fallbackTitle,
    videoSize: Number(extra.videoSize) || 0,
    videoHash: safeStr(extra.videoHash || "").trim()
  };
}

/**
 * Checks whether a returned subtitle filename explicitly belongs to a DIFFERENT episode/season.
 * Returns: 1 (exact match), 0 (neutral/unspecified), -1 (explicit mismatch).
 */
export function checkEpisodeAlignment(subText, targetSeason, targetEpisode) {
  if (targetEpisode === null || targetEpisode === undefined) return 0;
  const t = safeStr(subText);

  const seRange = t.match(/S(\d{1,2})\s*E(\d{1,4})\s*[-~]\s*E?(\d{1,4})/i);
  if (seRange) {
    const rs = Number(seRange[1]);
    const e1 = Number(seRange[2]);
    const e2 = Number(seRange[3]);
    if (targetSeason !== null && targetSeason > 0 && rs !== targetSeason) return -1;
    return targetEpisode >= e1 && targetEpisode <= e2 ? 1 : -1;
  }

  const seMulti = t.match(/S(\d{1,2})\s*[._-]?\s*(E\d{1,4}(?:[._-]?E\d{1,4})+)/i);
  if (seMulti) {
    const ms = Number(seMulti[1]);
    if (targetSeason !== null && targetSeason > 0 && ms !== targetSeason) return -1;
    const epMatches = seMulti[2].match(/\d{1,4}/g) || [];
    return epMatches.some((n) => Number(n) === targetEpisode) ? 1 : -1;
  }

  const se = t.match(/S(\d{1,2})\s*[._-]?\s*E(\d{1,4})(?!\d)/i);
  if (se) {
    const s = Number(se[1]);
    const e = Number(se[2]);
    if (targetSeason !== null && targetSeason > 0 && s !== targetSeason) return -1;
    return e === targetEpisode ? 1 : -1;
  }

  const xMatch = t.match(/(?:^|[^\d])(\d{1,2})x(\d{2,3})(?!\d)/i);
  if (xMatch && Number(xMatch[1]) < 40 && Number(xMatch[2]) < 500) {
    const xs = Number(xMatch[1]);
    const xe = Number(xMatch[2]);
    if (targetSeason !== null && targetSeason > 0 && xs !== targetSeason) return -1;
    return xe === targetEpisode ? 1 : -1;
  }

  const cnSeason = t.match(/第\s*(\d{1,2})\s*季/);
  if (cnSeason && targetSeason !== null && targetSeason > 0 && Number(cnSeason[1]) !== targetSeason) {
    return -1;
  }

  const epOnly = t.match(/(?:\bEP?(\d{1,4})(?!\d|[pPiI])|第\s*(\d{1,4})\s*[集话話期]|\[(\d{2,3})\])/i);
  if (epOnly) {
    const epVal = Number(epOnly[1] || epOnly[2] || epOnly[3]);
    if (![264, 265, 360, 480, 540, 576, 720].includes(epVal)) {
      return epVal === targetEpisode ? 1 : -1;
    }
  }

  return 0;
}

/**
 * Resolves English/Chinese titles, release year, and expected duration (ms) using:
 *   1. Cinemeta (free, zero-key, global CDN — IMDb ID -> English title, year, runtime)
 *   2. Wikidata SPARQL (free, zero-key — IMDb or TMDB ID -> Chinese & English title + IMDb ID)
 *   3. Optional TMDB API (only when `tmdbApiKey` is configured in env/config)
 */
export async function resolveMetadata(reqInfo, { tmdbApiKey = "" } = {}) {
  const meta = {
    zhTitle: "",
    enTitle: "",
    origTitle: "",
    year: "",
    durationMs: 0
  };

  const tasks = [];

  // 1. Cinemeta (fast, free, zero-key) for IMDb IDs
  if (reqInfo.imdbId) {
    const cmType = reqInfo.isTv ? "series" : "movie";
    const cmUrl = `${CINEMETA_BASE}/${cmType}/${encodeURIComponent(reqInfo.imdbId)}.json`;
    tasks.push(
      fetchJson(cmUrl, { timeoutMs: 4500 }).then((data) => {
        const m = data && data.meta;
        if (!m) return;
        if (m.name && !meta.enTitle) meta.enTitle = safeStr(m.name).trim();
        const yr = safeStr(m.year || m.releaseInfo).match(/\b(19|20)\d{2}\b/);
        if (yr && !meta.year) meta.year = yr[0];
        const rt = safeStr(m.runtime).match(/(\d+)/);
        if (rt && !meta.durationMs) meta.durationMs = Number(rt[1]) * 60 * 1000;
      })
    );
  }

  // 2. Wikidata zero-key lookup for Chinese localized title (and TMDB -> title/IMDb when no TMDB key)
  if (reqInfo.imdbId || (reqInfo.tmdbId && !tmdbApiKey)) {
    const prop = reqInfo.imdbId
      ? `wdt:P345 "${reqInfo.imdbId.replace(/[^a-z0-9]/gi, "")}"`
      : `${reqInfo.isTv ? "wdt:P4983" : "wdt:P4947"} "${reqInfo.tmdbId.replace(/\D/g, "")}"`;
    const sparql = `SELECT ?lbl ?lang WHERE { ?item ${prop}. ?item rdfs:label ?lbl. BIND(LANG(?lbl) AS ?lang) FILTER(?lang IN ("zh-hans","zh-cn","zh","zh-hant","en")) } LIMIT 8`;
    const wdUrl = `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(sparql)}`;
    tasks.push(
      fetchJson(wdUrl, {
        headers: {
          Accept: "application/sparql-results+json",
          "User-Agent": "xunlei-subtitles-addon/1.0 (https://github.com/ReDeasney/xunlei-subtitles)"
        },
        timeoutMs: 3200
      }).then((wd) => {
        const rows = wd && wd.results && wd.results.bindings;
        if (!Array.isArray(rows)) return;
        const byLang = {};
        for (const r of rows) {
          const l = r.lang && r.lang.value;
          const v = r.lbl && r.lbl.value;
          if (l && v && !byLang[l]) byLang[l] = v.trim();
        }
        if (!meta.zhTitle) {
          meta.zhTitle = byLang["zh-hans"] || byLang["zh-cn"] || byLang["zh"] || byLang["zh-hant"] || "";
        }
        if (!meta.enTitle && byLang["en"]) {
          meta.enTitle = byLang["en"];
        }
      })
    );
  }

  // 3. Optional TMDB enrichment if user configured TMDB_API_KEY
  if (tmdbApiKey && (reqInfo.tmdbId || reqInfo.imdbId)) {
    tasks.push(
      (async () => {
        let tid = reqInfo.tmdbId;
        if (!tid && reqInfo.imdbId) {
          const findUrl = `https://api.themoviedb.org/3/find/${encodeURIComponent(reqInfo.imdbId)}?api_key=${encodeURIComponent(tmdbApiKey)}&external_source=imdb_id&language=zh-CN`;
          const found = await fetchJson(findUrl, { timeoutMs: 4500 });
          const list = reqInfo.isTv ? found && found.tv_results : found && found.movie_results;
          const alt = reqInfo.isTv ? found && found.movie_results : found && found.tv_results;
          const hit = (list && list[0]) || (alt && alt[0]);
          if (hit) {
            tid = String(hit.id);
            if (hit.title || hit.name) meta.zhTitle = safeStr(hit.title || hit.name).trim();
            if (hit.original_title || hit.original_name) meta.origTitle = safeStr(hit.original_title || hit.original_name).trim();
            const dt = safeStr(hit.release_date || hit.first_air_date);
            if (/^\d{4}/.test(dt)) meta.year = dt.slice(0, 4);
          }
        }
        if (tid) {
          const ep = reqInfo.isTv ? "tv" : "movie";
          const detailUrl = `https://api.themoviedb.org/3/${ep}/${encodeURIComponent(tid)}?api_key=${encodeURIComponent(tmdbApiKey)}&language=zh-CN`;
          const d = await fetchJson(detailUrl, { timeoutMs: 4500 });
          if (d) {
            if (d.title || d.name) meta.zhTitle = safeStr(d.title || d.name).trim();
            if (d.original_title || d.original_name) meta.origTitle = safeStr(d.original_title || d.original_name).trim();
            const dt = safeStr(d.release_date || d.first_air_date);
            if (!meta.year && /^\d{4}/.test(dt)) meta.year = dt.slice(0, 4);
            const rt = Number(d.runtime || (Array.isArray(d.episode_run_time) && d.episode_run_time[0])) || 0;
            if (rt > 0) meta.durationMs = rt * 60 * 1000;
          }
        }
      })()
    );
  }

  await Promise.allSettled(tasks);
  return meta;
}

export function buildSearchQueries(reqInfo, meta) {
  const queries = [];
  const seen = new Set();

  function addQuery(q) {
    const cleaned = safeStr(q)
      .replace(/\{tmdbid=\d+\}/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned || cleaned.length < 2) return;
    if (/^(?:第\s*\d+\s*[集话話期]|S\d+E\d+|EP?\d+)$/i.test(cleaned)) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    queries.push(cleaned);
  }

  if (reqInfo.keyword) {
    addQuery(
      reqInfo.epTag && !reqInfo.keyword.toUpperCase().includes(reqInfo.epTag)
        ? `${reqInfo.keyword} ${reqInfo.epTag}`
        : reqInfo.keyword
    );
    addQuery(reqInfo.keyword);
  }

  if (reqInfo.filename) {
    const stem = stripMediaExtension(reqInfo.filename);
    if (!/^(?:S\d+E\d+|\d+|第\s*\d+\s*集)$/i.test(stem)) {
      addQuery(reqInfo.filename);
    }
  }

  const cleanFileTitle = stripMediaExtension(reqInfo.filename || reqInfo.fallbackTitle)
    .replace(/\{tmdbid=\d+\}/gi, " ")
    .replace(/[.\s_-]*\bS\d{1,2}\s*E\d{1,4}\b.*$/i, "")
    .replace(/[.\s_-]*\bEP?\d{1,4}\b.*$/i, "")
    .replace(/[.\s_-]*-\s*第\s*\d+\s*[集话話期].*$/i, "")
    .replace(/[.\s_-]+\b(?:2160p|1080p|720p|480p|UHD|BluRay|Blu-ray|WEB-DL|WEBRip|HDTV|REMUX)\b.*$/i, "")
    .replace(/[.\s_-]*\((?:19|20)\d{2}\)\s*$/i, "")
    .replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const titles = [meta.enTitle, meta.zhTitle, meta.origTitle, cleanFileTitle];
  for (const tRaw of titles) {
    const t = safeStr(tRaw).trim();
    if (!t) continue;
    if (reqInfo.epTag) {
      const isAscii = /^[A-Za-z0-9\s.'\-:&]+$/.test(t);
      if (isAscii) {
        addQuery(`${t.replace(/[:']/g, "").trim().replace(/\s+/g, ".")}.${reqInfo.epTag}`);
      }
      addQuery(`${t} ${reqInfo.epTag}`);
    } else if (meta.year && !t.includes(meta.year)) {
      addQuery(`${t} ${meta.year}`);
      addQuery(t);
    } else {
      addQuery(t);
    }
  }

  return queries.slice(0, 5);
}

export async function queryXunleiByName(queryStr) {
  const url = `${XUNLEI_SUB_API}?name=${encodeURIComponent(queryStr)}`;
  const payload = await fetchJson(url, { timeoutMs: 10000 });
  if (!payload || !Array.isArray(payload.data)) return [];
  return payload.data;
}

export function classifyLanguage(item) {
  const langs = Array.isArray(item.languages) ? item.languages.join(",") : safeStr(item.languages);
  const text = `${langs} ${safeStr(item.simple_name)} ${safeStr(item.name)}`.toLowerCase();

  const hasChs = /简体|简中|简英|\bchs\b|\bzh[-_]?cn\b|\bgb\b|\bsc\b/.test(text);
  const hasCht = /繁体|繁中|繁英|\bcht\b|\bzh[-_]?tw\b|\bzh[-_]?hk\b|\bbig5\b|\btc\b/.test(text);
  const hasEn = /英语|英文|中英|简英|繁英|双语|\beng\b|\ben\b/.test(text);
  const isBilingual =
    /双语|中英|简英|繁英|chs[&_.\-]eng|cht[&_.\-]eng|dual/.test(text) ||
    ((hasChs || hasCht) && hasEn && langs.includes(","));
  const isFx = /特效/.test(text);

  // Stremio / EplayerX standard ISO 639-2 language codes ("chi" / "eng" / "jpn")
  let iso639 = "chi";
  let bcp47 = "zh-CN";
  let badge = "中文";
  if (isBilingual) {
    iso639 = "chi";
    bcp47 = hasCht && !hasChs ? "zh-TW" : "zh-CN";
    badge = hasCht && !hasChs ? "繁英双语" : "简英双语";
  } else if (hasCht && !hasChs) {
    iso639 = "chi";
    bcp47 = "zh-TW";
    badge = "繁体";
  } else if (hasChs) {
    iso639 = "chi";
    bcp47 = "zh-CN";
    badge = "简体";
  } else if (hasEn) {
    iso639 = "eng";
    bcp47 = "en";
    badge = "英语";
  } else if (/日语|日文|\bjpn\b|\bja\b/.test(text)) {
    iso639 = "jpn";
    bcp47 = "ja";
    badge = "日语";
  } else {
    iso639 = "chi";
    bcp47 = "zh-CN";
    badge = langs || "未知语种";
  }

  return { iso639, bcp47, badge, isBilingual, hasChs, hasCht, hasEn, isFx };
}

function extractReleaseTokens(filename) {
  const low = safeStr(filename).toLowerCase();
  const list = [
    "2160p", "1080p", "720p", "bluray", "blu-ray", "remux",
    "web-dl", "webdl", "webrip", "hdtv", "imax", "extended", "director"
  ];
  return list.filter((tok) => low.includes(tok));
}

export async function searchXunleiSubtitles(reqInfo, options = {}) {
  const preferFormat = safeStr(options.preferFormat || "ass_first");
  const preferLang = safeStr(options.preferLang || "bilingual");
  const strictEp = options.strictEpisodeFilter !== undefined ? Boolean(options.strictEpisodeFilter) : true;
  const maxResults = Math.min(80, Math.max(5, Number(options.maxResults) || 30));

  const meta = await resolveMetadata(reqInfo, { tmdbApiKey: options.tmdbApiKey || "" });
  const queries = buildSearchQueries(reqInfo, meta);
  if (!queries.length) {
    return { subtitles: [], queries: [], meta };
  }

  const batches = await Promise.all(
    queries.map((q, qIdx) =>
      queryXunleiByName(q).then((rows) => ({ qIdx, query: q, rows }))
    )
  );

  const refTokens = extractReleaseTokens(`${reqInfo.filename} ${reqInfo.fallbackTitle}`);
  const seenIds = new Set();
  const candidates = [];

  for (const batch of batches) {
    for (const item of batch.rows || []) {
      if (!item || !item.url) continue;

      let subUrl = safeStr(item.url).trim();
      if (!/^https?:\/\//i.test(subUrl)) continue;
      if (subUrl.startsWith("http://subtitle.v.geilijiasu.com/")) {
        subUrl = "https://" + subUrl.slice(7);
      }

      let ext = safeStr(item.ext).toLowerCase().trim();
      if (!ext) {
        const em = subUrl.split("?")[0].match(/\.([a-z0-9]{2,4})$/i);
        if (em) ext = em[1].toLowerCase();
      }
      if (!ALLOWED_EXTS.has(ext)) continue;

      const dedupKey = safeStr(item.cid || item.gcid || subUrl);
      if (seenIds.has(dedupKey)) continue;
      seenIds.add(dedupKey);

      const combinedName = `${safeStr(item.name)} ${safeStr(item.simple_name)}`;
      const epAlign = checkEpisodeAlignment(combinedName, reqInfo.season, reqInfo.episode);
      if (strictEp && epAlign === -1) continue;

      const langInfo = classifyLanguage(item);

      let score = 100 - batch.qIdx * 6;
      if (epAlign === 1) score += 55;
      else if (epAlign === -1) score -= 80;

      const isAss = ext === "ass" || ext === "ssa";
      if (preferFormat === "ass_first" && isAss) score += 24;
      else if (preferFormat === "srt_first" && ext === "srt") score += 24;
      if (langInfo.isFx) score += 10;

      if (preferLang === "bilingual") {
        if (langInfo.isBilingual && !langInfo.hasCht) score += 36;
        else if (langInfo.isBilingual) score += 32;
        else if (langInfo.hasChs) score += 24;
        else if (langInfo.hasCht) score += 14;
      } else if (preferLang === "zh_cn") {
        if (langInfo.hasChs) score += 34;
        if (langInfo.isBilingual) score += 12;
      } else if (preferLang === "zh_tw") {
        if (langInfo.hasCht) score += 34;
        if (langInfo.isBilingual) score += 12;
      } else if (preferLang === "en") {
        if (langInfo.hasEn) score += 34;
      }

      const lowSubName = safeStr(item.name).toLowerCase();
      for (const tok of refTokens) {
        if (lowSubName.includes(tok)) score += 8;
      }

      const subDurMs = Number(item.duration) || 0;
      let durTag = formatDurationMs(subDurMs);
      if (meta.durationMs > 0 && subDurMs > 0) {
        const diffSec = Math.abs(subDurMs - meta.durationMs) / 1000;
        if (diffSec <= 45) {
          score += 35;
          durTag = `⏱${durTag}`;
        } else if (diffSec <= 180) {
          score += 16;
        } else if (diffSec > 900) {
          score -= 55;
        }
      }

      const nativeScore = (Number(item.score) || 0) + (Number(item.fingerprintf_score) || 0);
      if (nativeScore > 0) score += Math.min(15, Math.round(nativeScore / 10));

      let rawLabel = safeStr(item.name || item.simple_name || "迅雷字幕").trim();
      rawLabel = stripMediaExtension(rawLabel).replace(/\.(?:ass|ssa|srt|vtt)$/i, "");
      if (rawLabel.length > 68) rawLabel = rawLabel.slice(0, 65) + "...";

      const metaBadges = [ext.toUpperCase(), langInfo.badge];
      if (langInfo.isFx) metaBadges.push("特效");
      if (durTag) metaBadges.push(durTag);
      const displayLabel = `[${metaBadges.join(" · ")}] ${rawLabel}`;

      candidates.push({
        id: `xl_${dedupKey}`,
        url: subUrl,
        lang: langInfo.iso639,
        label: displayLabel,
        name: displayLabel,
        subtitleFileName: `${rawLabel}.${ext}`,
        SubFormat: ext,
        _score: score
      });
    }
  }

  candidates.sort((a, b) => b._score - a._score);

  const subtitles = candidates.slice(0, maxResults).map(({ _score, ...rest }) => rest);
  return { subtitles, queries, meta };
}
