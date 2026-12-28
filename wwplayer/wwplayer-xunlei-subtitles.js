// WWPlayer Nexus 扩展模块：迅雷智能字幕（免登录、免 Token，支持 TMDB 双语片名补全、季集严选、时长比对与 ASS/双语优先排序）
// 遵循 WWPlayer Nexus Host Contract 7 规范：单文件纯 JS，无 import/export，无顶层副作用。

var WidgetMetadata = {
  id: "redeasney.xunlei.subtitles",
  title: "迅雷字幕",
  description:
    "免登录、免 Token 在线字幕搜索模块。直连迅雷云端海量 ASS/SRT 字幕库，自动联动内置 TMDB 补全中英文原名、年份、SxxExx 季集号与正片时长，支持播放器搜索框手动关键词、多路并发搜索、防串集过滤、时长吻合度打分与双语/ASS 优先排序。",
  version: "1.0.1",
  author: "ReDeasney",
  site: "https://github.com/ReDeasney/media-badge-matcher",
  globalParams: [
    {
      name: "preferFormat",
      title: "字幕格式偏好",
      description: "ASS/SSA 支持字体排版与双语特效，SRT 兼容性最轻量。",
      type: "enumeration",
      defaultValue: "ass_first",
      enumOptions: [
        { title: "ASS / SSA 优先（推荐）", value: "ass_first" },
        { title: "SRT 纯文本优先", value: "srt_first" },
        { title: "不限格式（仅按匹配度排序）", value: "any" }
      ]
    },
    {
      name: "preferLang",
      title: "语言与双语偏好",
      description: "选择「跟随播放器」时会根据当前界面请求的语言自动优先匹配简中、繁中或英文。",
      type: "enumeration",
      defaultValue: "auto",
      enumOptions: [
        { title: "跟随播放器语言（简英双语/简中优先）", value: "auto" },
        { title: "双语字幕优先（简英 / 繁英 / 中英）", value: "bilingual" },
        { title: "简体中文优先", value: "zh_cn" },
        { title: "繁体中文优先", value: "zh_tw" },
        { title: "英文字幕优先", value: "en" }
      ]
    },
    {
      name: "strictEpisodeFilter",
      title: "剧集严格防串集过滤",
      description: "开启后，搜索剧集时自动剔除明确标有其它集数（如搜 E02 却混入 E01/E12）的串集字幕。",
      type: "boolean",
      defaultValue: true
    },
    {
      name: "maxResults",
      title: "最大返回条数",
      description: "精选评分最高的前 N 条字幕（默认 30 条）。",
      type: "number",
      defaultValue: 30
    },
    {
      name: "extraKeyword",
      title: "手动覆盖搜索词（可选）",
      description: "日常请留空！仅当遇到无 TMDB 信息且文件名被完全打乱的极冷门视频时，可临时填入片名强搜。",
      type: "string",
      defaultValue: ""
    }
  ],
  modules: [
    {
      id: "subtitles",
      title: "迅雷在线字幕",
      type: "subtitle",
      functionName: "loadSubtitles",
      cacheDuration: 0,
      timeoutSeconds: 20,
      params: [
        {
          name: "language",
          title: "语言",
          type: "language",
          defaultValue: "zh-CN"
        }
      ]
    }
  ]
};

var XUNLEI_SUB_API = "https://api-shoulei-ssl.xunlei.com/oracle/subtitle";
var ALLOWED_EXTS = { ass: 1, ssa: 1, srt: 1, vtt: 1 };

function safeStr(v) {
  return v === null || v === undefined ? "" : String(v);
}

function pad2(n) {
  var num = Number(n);
  if (!Number.isFinite(num) || num < 0) return "";
  return num < 10 ? "0" + num : String(num);
}

function formatDurationMs(ms) {
  var totalSec = Math.round((Number(ms) || 0) / 1000);
  if (totalSec <= 0) return "";
  var h = Math.floor(totalSec / 3600);
  var m = Math.floor((totalSec % 3600) / 60);
  var s = totalSec % 60;
  if (h > 0) {
    return h + ":" + pad2(m) + ":" + pad2(s);
  }
  return pad2(m) + ":" + pad2(s);
}

function extractCleanBasename(rawPath) {
  var s = safeStr(rawPath).trim();
  if (!s) return "";
  var noQuery = s.split("?")[0].split("#")[0];
  var parts = noQuery.replace(/\\/g, "/").split("/");
  var last = parts[parts.length - 1] || "";
  try {
    last = decodeURIComponent(last);
  } catch (_) {}
  return last
    .replace(/\.\(?cas\)?$/i, "")
    .replace(/\.strm$/i, "")
    .trim();
}

function stripMediaExtension(name) {
  return safeStr(name).replace(/\.(?:mkv|mp4|m4v|avi|mov|ts|m2ts|webm|flv|wmv|iso|rmvb)$/i, "").trim();
}

/**
 * Parses season & episode numbers from explicit params or filename patterns (`S01E08`, `1x08`, `EP08`, `第8集`).
 */
function resolveEpisodeCoords(params, rawNames) {
  var rawS = params && (params.seasonNumber !== undefined && params.seasonNumber !== null && params.seasonNumber !== "" ? params.seasonNumber : params.season);
  var rawE = params && (params.episodeNumber !== undefined && params.episodeNumber !== null && params.episodeNumber !== "" ? params.episodeNumber : params.episode);
  var sNum = rawS !== undefined && rawS !== null && rawS !== "" ? Number(rawS) : null;
  var eNum = rawE !== undefined && rawE !== null && rawE !== "" ? Number(rawE) : null;

  if (!Number.isFinite(sNum)) sNum = null;
  if (!Number.isFinite(eNum) || eNum <= 0) eNum = null;

  if (eNum === null) {
    for (var i = 0; i < rawNames.length; i++) {
      var txt = safeStr(rawNames[i]);
      var mSe = txt.match(/\bS(\d{1,2})\s*E(\d{1,4})\b/i);
      if (mSe) {
        if (sNum === null) sNum = Number(mSe[1]);
        eNum = Number(mSe[2]);
        break;
      }
      var mEp = txt.match(/(?:\bEP?(\d{1,4})\b|第\s*(\d{1,4})\s*[集话話期])/i);
      if (mEp) {
        eNum = Number(mEp[1] || mEp[2]);
        break;
      }
    }
  }

  var tag = "";
  if (eNum !== null) {
    var effSeason = sNum !== null ? sNum : 1;
    tag = "S" + pad2(effSeason) + "E" + pad2(eNum);
  }
  return { season: sNum, episode: eNum, tag: tag };
}

/**
 * Checks whether a returned subtitle filename explicitly belongs to a DIFFERENT episode/season.
 * Returns:
 *   1  -> explicit exact episode match!
 *   0  -> no explicit episode number mentioned in subtitle name (neutral)
 *  -1  -> explicitly mentions a DIFFERENT season or episode (mismatch!)
 */
function checkEpisodeAlignment(subText, targetSeason, targetEpisode) {
  if (targetEpisode === null) return 0;
  var t = safeStr(subText);

  // 1. Standard SxxExx (including S01E01-E12 range or S01E01E02 multi-episode)
  var seRange = t.match(/S(\d{1,2})\s*E(\d{1,4})\s*[-~]\s*E?(\d{1,4})/i);
  if (seRange) {
    var rs = Number(seRange[1]);
    var e1 = Number(seRange[2]);
    var e2 = Number(seRange[3]);
    if (targetSeason !== null && targetSeason > 0 && rs !== targetSeason) return -1;
    return targetEpisode >= e1 && targetEpisode <= e2 ? 1 : -1;
  }

  var seMulti = t.match(/S(\d{1,2})\s*[._-]?\s*(E\d{1,4}(?:[._-]?E\d{1,4})+)/i);
  if (seMulti) {
    var ms = Number(seMulti[1]);
    if (targetSeason !== null && targetSeason > 0 && ms !== targetSeason) return -1;
    var epMatches = seMulti[2].match(/\d{1,4}/g) || [];
    for (var mi = 0; mi < epMatches.length; mi++) {
      if (Number(epMatches[mi]) === targetEpisode) return 1;
    }
    return -1;
  }

  var se = t.match(/S(\d{1,2})\s*[._-]?\s*E(\d{1,4})(?!\d)/i);
  if (se) {
    var s = Number(se[1]);
    var e = Number(se[2]);
    if (targetSeason !== null && targetSeason > 0 && s !== targetSeason) return -1;
    return e === targetEpisode ? 1 : -1;
  }

  // 2. 1x08 format (avoid matching resolutions like 1920x1080)
  var xMatch = t.match(/(?:^|[^\d])(\d{1,2})x(\d{2,3})(?!\d)/i);
  if (xMatch && Number(xMatch[1]) < 40 && Number(xMatch[2]) < 500) {
    var xs = Number(xMatch[1]);
    var xe = Number(xMatch[2]);
    if (targetSeason !== null && targetSeason > 0 && xs !== targetSeason) return -1;
    return xe === targetEpisode ? 1 : -1;
  }

  // 3. Chinese 第X季 / 第Y集 or standalone EP08 / [08]
  var cnSeason = t.match(/第\s*(\d{1,2})\s*季/);
  if (cnSeason && targetSeason !== null && targetSeason > 0 && Number(cnSeason[1]) !== targetSeason) {
    return -1;
  }

  var epOnly = t.match(/(?:\bEP?(\d{1,4})(?!\d|[pPiI])|第\s*(\d{1,4})\s*[集话話期]|\[(\d{2,3})\])/i);
  if (epOnly) {
    var epVal = Number(epOnly[1] || epOnly[2] || epOnly[3]);
    // Ignore common resolution/year/codec numbers inside brackets like [1080] [720] [264] [265]
    if ([264, 265, 360, 480, 540, 576, 720].indexOf(epVal) < 0) {
      return epVal === targetEpisode ? 1 : -1;
    }
  }

  return 0;
}

/**
 * Enriches title metadata (Chinese title, original/English title, year, expected duration in ms)
 * via WWPlayer's built-in zero-key `Widget.tmdb.get()` pipeline when TMDB ID is available.
 */
async function enrichFromTmdb(params, isTv) {
  var info = {
    zhTitle: "",
    origTitle: "",
    enTitle: "",
    year: "",
    durationMs: 0
  };

  // Read any pre-populated tmdbInfo from host first
  var pre = params && params.tmdbInfo;
  if (pre && typeof pre === "object") {
    info.zhTitle = safeStr(pre.title || pre.name).trim();
    info.origTitle = safeStr(pre.original_title || pre.original_name || pre.originalTitle).trim();
    var preDate = safeStr(pre.release_date || pre.first_air_date || pre.releaseDate);
    if (/^\d{4}/.test(preDate)) info.year = preDate.slice(0, 4);
    var preRun = Number(pre.runtime || (Array.isArray(pre.episode_run_time) && pre.episode_run_time[0])) || 0;
    if (preRun > 0) info.durationMs = preRun * 60 * 1000;
  }

  // Also check explicit media duration if passed by host player (seconds or ms)
  var mediaObj = (params && params.media && typeof params.media === "object") ? params.media : {};
  var rawDur = Number((params && params.duration) || mediaObj.duration || mediaObj.runTimeSeconds) || 0;
  if (rawDur > 0) {
    // Heuristic: < 40000 means seconds, >= 40000 means milliseconds (or ticks if > 1e9)
    if (rawDur > 1e9) info.durationMs = Math.round(rawDur / 10000);
    else if (rawDur < 40000) info.durationMs = Math.round(rawDur * 1000);
    else info.durationMs = Math.round(rawDur);
  }

  var tmdbId = isTv
    ? (params && (params.seriesTmdbId || params.tmdbId))
    : (params && params.tmdbId);

  if (!tmdbId || typeof Widget === "undefined" || !Widget.tmdb || typeof Widget.tmdb.get !== "function") {
    return info;
  }

  var endpoint = (isTv ? "/tv/" : "/movie/") + encodeURIComponent(String(tmdbId));
  try {
    var zhData = await Widget.tmdb.get(endpoint, { params: { language: "zh-CN" } });
    if (zhData && typeof zhData === "object") {
      if (!info.zhTitle) info.zhTitle = safeStr(zhData.title || zhData.name).trim();
      if (!info.origTitle) info.origTitle = safeStr(zhData.original_title || zhData.original_name).trim();
      var dt = safeStr(zhData.release_date || zhData.first_air_date);
      if (!info.year && /^\d{4}/.test(dt)) info.year = dt.slice(0, 4);
      if (!info.durationMs) {
        var rt = Number(zhData.runtime || (Array.isArray(zhData.episode_run_time) && zhData.episode_run_time[0])) || 0;
        if (rt > 0) info.durationMs = rt * 60 * 1000;
      }
    }

    // Fetch exact TV episode runtime or English title for non-Latin shows (e.g. Japanese anime / Korean drama)
    var hasNonLatinOrig = info.origTitle && !/^[A-Za-z0-9\s.,:'"!?&\-]+$/.test(info.origTitle);
    if (hasNonLatinOrig) {
      var enData = await Widget.tmdb.get(endpoint, { params: { language: "en-US" } });
      if (enData && typeof enData === "object") {
        info.enTitle = safeStr(enData.title || enData.name).trim();
      }
    }
  } catch (_) {
    // Non-fatal: continue with title/filename search even if TMDB lookup fails
  }

  return info;
}

/**
 * Builds up to 5 clean, deduplicated search queries ordered from most specific to broadest.
 */
function buildSearchQueries(params, tmdbInfo, epCoords) {
  var queries = [];
  var seen = Object.create(null);

  function addQuery(q) {
    var cleaned = safeStr(q)
      .replace(/\{tmdbid=\d+\}/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned || cleaned.length < 2) return;
    // Skip meaningless bare episode placeholders like "第 1 集" or "S01E01" without show name
    if (/^(?:第\s*\d+\s*[集话話期]|S\d+E\d+|EP?\d+)$/i.test(cleaned)) return;
    var key = cleaned.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    queries.push(cleaned);
  }

  // 1. User manual override keyword OR in-player subtitle search box input (`keyword` / `query`)
  var manual = safeStr(params && (params.extraKeyword || params.keyword || params.query)).trim();
  if (manual) {
    addQuery(epCoords.tag && manual.toUpperCase().indexOf(epCoords.tag) < 0 ? manual + " " + epCoords.tag : manual);
    addQuery(manual);
  }

  // 2. Original media filename (gives best release-group timing match on Xunlei!)
  var mediaObj = (params && params.media && typeof params.media === "object") ? params.media : {};
  var rawFile = extractCleanBasename(
    (params && (params.fileName || params.filename || params.path)) ||
    mediaObj.fileName ||
    mediaObj.path ||
    mediaObj.name ||
    ""
  );
  if (rawFile) {
    var stem = stripMediaExtension(rawFile);
    // Only use raw filename directly if it contains more than a bare episode number
    if (!/^(?:S\d+E\d+|\d+|第\s*\d+\s*集)$/i.test(stem)) {
      addQuery(rawFile);
    }
  }

  // 3. Collect distinct candidate show/movie titles
  var seriesName = safeStr(params && (params.seriesName || params.seriesTitle)).trim();
  var rawTitle = safeStr(params && params.title).trim();

  // If rawTitle itself looks like a full release filename (e.g. "Breaking.Bad.S01E02.1080p.BluRay.mkv"),
  // include it directly as a high-signal release query before stripping tags!
  if (rawTitle && !rawFile && (/\b(?:2160p|1080p|720p|bluray|blu-ray|web-dl|webrip|remux|hdtv|x264|x265|hevc)\b/i.test(rawTitle) || /\.(?:mkv|mp4|avi|strm)\b/i.test(rawTitle))) {
    addQuery(rawTitle);
  }

  var cleanRawTitle = stripMediaExtension(rawTitle)
    .replace(/\{tmdbid=\d+\}/gi, " ")
    .replace(/[.\s_-]*\bS\d{1,2}\s*E\d{1,4}\b.*$/i, "")
    .replace(/[.\s_-]*\bEP?\d{1,4}\b.*$/i, "")
    .replace(/[.\s_-]*-\s*第\s*\d+\s*[集话話期].*$/i, "")
    .replace(/\s*第\s*\d+\s*[集话話期].*$/i, "")
    .replace(/[.\s_-]+\b(?:2160p|1080p|720p|480p|UHD|BluRay|Blu-ray|WEB-DL|WEBRip|HDTV|REMUX)\b.*$/i, "")
    .replace(/[.\s_-]*\((?:19|20)\d{2}\)\s*$/i, "")
    .replace(/[._]+/g, " ")
    .replace(/\s*-\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  var candidateTitles = [
    tmdbInfo.origTitle,
    tmdbInfo.enTitle,
    tmdbInfo.zhTitle,
    seriesName,
    cleanRawTitle
  ];

  for (var i = 0; i < candidateTitles.length; i++) {
    var t = safeStr(candidateTitles[i]).trim();
    if (!t) continue;
    if (epCoords.tag) {
      // TV query: `Breaking.Bad.S01E01` / `绝命毒师 S01E01`
      var isAscii = /^[A-Za-z0-9\s.'\-:&]+$/.test(t);
      if (isAscii) {
        addQuery(t.replace(/[:']/g, "").trim().replace(/\s+/g, ".") + "." + epCoords.tag);
      }
      addQuery(t + " " + epCoords.tag);
    } else if (tmdbInfo.year && t.indexOf(tmdbInfo.year) < 0) {
      addQuery(t + " " + tmdbInfo.year);
      addQuery(t);
    } else {
      addQuery(t);
    }
  }

  // Fallback raw title
  if (rawTitle) addQuery(rawTitle);

  return queries.slice(0, 5);
}

/**
 * Queries Xunlei's Oracle Subtitle API for a single keyword.
 */
async function queryXunleiByName(queryStr) {
  try {
    var resp = await Widget.http.get(XUNLEI_SUB_API, {
      params: { name: queryStr },
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
      },
      timeout: 12000
    });
    if (!resp || !resp.ok) return [];
    var payload = typeof resp.data === "string" ? JSON.parse(resp.data) : resp.data;
    if (!payload || !Array.isArray(payload.data)) return [];
    return payload.data;
  } catch (_) {
    return [];
  }
}

/**
 * Classifies subtitle language & bilingual status from Xunlei's `languages`, `name`, and `simple_name`.
 */
function classifyLanguage(item) {
  var langs = Array.isArray(item.languages) ? item.languages.join(",") : safeStr(item.languages);
  var text = (langs + " " + safeStr(item.simple_name) + " " + safeStr(item.name)).toLowerCase();

  var hasChs = /简体|简中|简英|\bchs\b|\bzh[-_]?cn\b|\bgb\b|\bsc\b/.test(text);
  var hasCht = /繁体|繁中|繁英|\bcht\b|\bzh[-_]?tw\b|\bzh[-_]?hk\b|\bbig5\b|\btc\b/.test(text);
  var hasEn = /英语|英文|中英|简英|繁英|双语|\beng\b|\ben\b/.test(text);
  var isBilingual = /双语|中英|简英|繁英|chs[&_.\-]eng|cht[&_.\-]eng|dual/.test(text) || ((hasChs || hasCht) && hasEn && langs.indexOf(",") >= 0);
  var isFx = /特效/.test(text);

  var bcp47 = "zh-CN";
  var badge = "中文";
  if (isBilingual) {
    bcp47 = hasCht && !hasChs ? "zh-TW" : "zh-CN";
    badge = hasCht && !hasChs ? "繁英双语" : "简英双语";
  } else if (hasCht && !hasChs) {
    bcp47 = "zh-TW";
    badge = "繁体";
  } else if (hasChs) {
    bcp47 = "zh-CN";
    badge = "简体";
  } else if (hasEn) {
    bcp47 = "en";
    badge = "英语";
  } else if (/日语|日文|\bjpn\b|\bja\b/.test(text)) {
    bcp47 = "ja";
    badge = "日语";
  } else {
    bcp47 = "zh-CN";
    badge = langs || "未知语种";
  }

  return {
    lang: bcp47,
    badge: badge,
    isBilingual: isBilingual,
    hasChs: hasChs,
    hasCht: hasCht,
    hasEn: hasEn,
    isFx: isFx
  };
}

function extractReleaseTokens(filename) {
  var low = safeStr(filename).toLowerCase();
  var tokens = [];
  var candidates = ["2160p", "1080p", "720p", "bluray", "blu-ray", "remux", "web-dl", "webdl", "webrip", "hdtv", "imax", "extended", "director"];
  for (var i = 0; i < candidates.length; i++) {
    if (low.indexOf(candidates[i]) >= 0) tokens.push(candidates[i]);
  }
  return tokens;
}

async function loadSubtitles(params) {
  var p = params || {};
  var preferFormat = safeStr(p.preferFormat || "ass_first");
  var preferLang = safeStr(p.preferLang || "auto");
  var hostLang = safeStr(p.language || "zh-CN").toLowerCase();
  var strictEp = p.strictEpisodeFilter !== undefined ? Boolean(p.strictEpisodeFilter) : true;
  var maxResults = Math.min(80, Math.max(5, Number(p.maxResults) || 30));

  var mediaObj = (p.media && typeof p.media === "object") ? p.media : {};
  var rawContextStrings = [
    p.fileName,
    p.path,
    mediaObj.fileName,
    mediaObj.path,
    mediaObj.name,
    p.title,
    p.episodeName
  ];
  var epCoords = resolveEpisodeCoords(p, rawContextStrings);
  var isTv =
    epCoords.episode !== null ||
    safeStr(p.type || p.mediaType).toLowerCase() === "tv" ||
    safeStr(p.type || p.mediaType).toLowerCase() === "episode" ||
    Boolean(p.seriesName || p.seriesTitle || p.seriesTmdbId);

  var tmdbInfo = await enrichFromTmdb(p, isTv);
  var queries = buildSearchQueries(p, tmdbInfo, epCoords);
  if (!queries.length) {
    return [];
  }

  // Run all candidate queries concurrently
  var batches = await Promise.all(
    queries.map(function (q, qIdx) {
      return queryXunleiByName(q).then(function (rows) {
        return { qIdx: qIdx, query: q, rows: rows };
      });
    })
  );

  var refTokens = extractReleaseTokens(rawContextStrings.join(" "));
  var seenIds = Object.create(null);
  var candidates = [];

  for (var b = 0; b < batches.length; b++) {
    var batch = batches[b];
    var rows = batch.rows || [];
    for (var r = 0; r < rows.length; r++) {
      var item = rows[r];
      if (!item || !item.url) continue;

      var subUrl = safeStr(item.url).trim();
      if (!/^https?:\/\//i.test(subUrl)) continue;
      // Upgrade known Xunlei CDN URLs to HTTPS cleanly
      if (subUrl.indexOf("http://subtitle.v.geilijiasu.com/") === 0) {
        subUrl = "https://" + subUrl.slice(7);
      }

      var ext = safeStr(item.ext).toLowerCase().trim();
      if (!ext) {
        var em = subUrl.split("?")[0].match(/\.([a-z0-9]{2,4})$/i);
        if (em) ext = em[1].toLowerCase();
      }
      if (!ALLOWED_EXTS[ext]) continue;

      var dedupKey = safeStr(item.cid || item.gcid || subUrl);
      if (seenIds[dedupKey]) continue;
      seenIds[dedupKey] = true;

      var combinedName = safeStr(item.name) + " " + safeStr(item.simple_name);
      var epAlign = checkEpisodeAlignment(combinedName, epCoords.season, epCoords.episode);
      if (strictEp && epAlign === -1) {
        continue;
      }

      var langInfo = classifyLanguage(item);

      // Compute relevance score
      var score = 100 - batch.qIdx * 6;
      if (epAlign === 1) score += 55;
      else if (epAlign === -1) score -= 80;

      // Format preference
      var isAss = ext === "ass" || ext === "ssa";
      if (preferFormat === "ass_first" && isAss) score += 24;
      else if (preferFormat === "srt_first" && ext === "srt") score += 24;
      if (langInfo.isFx) score += 10;

      // Language preference
      var effPref = preferLang;
      if (effPref === "auto") {
        if (hostLang.indexOf("tw") >= 0 || hostLang.indexOf("hk") >= 0 || hostLang.indexOf("hant") >= 0) {
          effPref = "zh_tw";
        } else if (hostLang.indexOf("en") === 0) {
          effPref = "en";
        } else {
          effPref = "zh_cn_or_bi";
        }
      }

      if (effPref === "bilingual") {
        if (langInfo.isBilingual) score += 36;
        else if (langInfo.hasChs || langInfo.hasCht) score += 12;
      } else if (effPref === "zh_cn_or_bi") {
        if (langInfo.isBilingual && !langInfo.hasCht) score += 34;
        else if (langInfo.isBilingual) score += 28;
        else if (langInfo.hasChs) score += 26;
        else if (langInfo.hasCht) score += 10;
      } else if (effPref === "zh_cn") {
        if (langInfo.hasChs) score += 32;
        if (langInfo.isBilingual) score += 10;
      } else if (effPref === "zh_tw") {
        if (langInfo.hasCht) score += 34;
        if (langInfo.isBilingual) score += 10;
      } else if (effPref === "en") {
        if (langInfo.hasEn) score += 34;
      }

      // Release token overlap (BluRay / WEB-DL / 2160p / IMAX / Extended)
      var lowSubName = safeStr(item.name).toLowerCase();
      for (var tk = 0; tk < refTokens.length; tk++) {
        if (lowSubName.indexOf(refTokens[tk]) >= 0) score += 8;
      }

      // Duration proximity check
      var subDurMs = Number(item.duration) || 0;
      var durTag = formatDurationMs(subDurMs);
      if (tmdbInfo.durationMs > 0 && subDurMs > 0) {
        var diffSec = Math.abs(subDurMs - tmdbInfo.durationMs) / 1000;
        if (diffSec <= 45) {
          score += 35;
          durTag = "⏱" + durTag;
        } else if (diffSec <= 180) {
          score += 16;
        } else if (diffSec > 900) {
          score -= 55;
        }
      }

      // Xunlei native rating tie-breaker
      var nativeScore = (Number(item.score) || 0) + (Number(item.fingerprintf_score) || 0);
      if (nativeScore > 0) score += Math.min(15, Math.round(nativeScore / 10));

      var rawLabel = safeStr(item.name || item.simple_name || "迅雷字幕").trim();
      rawLabel = stripMediaExtension(rawLabel).replace(/\.(?:ass|ssa|srt|vtt)$/i, "");
      if (rawLabel.length > 68) rawLabel = rawLabel.slice(0, 65) + "...";

      var metaBadges = [ext.toUpperCase(), langInfo.badge];
      if (langInfo.isFx) metaBadges.push("特效");
      if (durTag) metaBadges.push(durTag);

      candidates.push({
        id: "xl_" + dedupKey,
        name: "[" + metaBadges.join(" · ") + "] " + rawLabel,
        lang: langInfo.lang,
        url: subUrl,
        _score: score
      });
    }
  }

  candidates.sort(function (a, b) {
    return b._score - a._score;
  });

  return candidates.slice(0, maxResults).map(function (c) {
    return {
      id: c.id,
      name: c.name,
      lang: c.lang,
      url: c.url
    };
  });
}
