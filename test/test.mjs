/**
 * Automated Unit + Live E2E Test Suite for Xunlei Subtitles Addon
 * Run: `node test/test.mjs`
 */

import assert from "node:assert/strict";
import { checkEpisodeAlignment, parseSubtitleRequest } from "../src/core.js";
import { handleRequest } from "../src/addon.js";

async function runTests() {
  // 1. Unit tests: ID & Extra parsing
  const r1 = parseSubtitleRequest("movie", "tt1300854.json", "filename=Iron.Man.3.2013.2160p.BluRay.mkv");
  assert.equal(r1.imdbId, "tt1300854");
  assert.equal(r1.isTv, false);
  assert.equal(r1.filename, "Iron.Man.3.2013.2160p.BluRay.mkv");

  const r2 = parseSubtitleRequest("series", "tt0903747:1:2", "filename=Breaking.Bad.S01E02.1080p.BluRay.mkv&videoSize=123456");
  assert.equal(r2.imdbId, "tt0903747");
  assert.equal(r2.season, 1);
  assert.equal(r2.episode, 2);
  assert.equal(r2.epTag, "S01E02");
  assert.equal(r2.isTv, true);

  const r3 = parseSubtitleRequest("movie", "tmdb:68721", "");
  assert.equal(r3.tmdbId, "68721");
  assert.equal(r3.isTv, false);

  // 2. Unit tests: strict anti-episode-mismatch filter
  assert.equal(checkEpisodeAlignment("Breaking.Bad.S01E02.1080p.ass", 1, 2), 1);
  assert.equal(checkEpisodeAlignment("Breaking.Bad.S01E01.1080p.ass", 1, 2), -1);
  assert.equal(checkEpisodeAlignment("Breaking.Bad.S02E02.1080p.ass", 1, 2), -1);
  assert.equal(checkEpisodeAlignment("绝命毒师.第2集.简英双语.ass", 1, 2), 1);
  assert.equal(checkEpisodeAlignment("绝命毒师.第12集.简英双语.ass", 1, 2), -1);
  assert.equal(checkEpisodeAlignment("绝命毒师.无集数标注.srt", 1, 2), 0);
  console.log("[PASS] Unit tests (ID parsing + strict anti-episode-mismatch)");

  // 3. Manifest & CORS & Configure page tests
  const optRes = await handleRequest(new Request("https://addon.test/manifest.json", { method: "OPTIONS" }));
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get("access-control-allow-origin"), "*");

  const manRes = await handleRequest(new Request("https://addon.test/manifest.json"));
  assert.equal(manRes.status, 200);
  const man = await manRes.json();
  assert.equal(man.id, "com.redeasney.xunlei.subtitles");
  assert.deepEqual(man.resources, ["subtitles"]);
  assert.ok(man.types.includes("movie") && man.types.includes("series"));
  assert.equal(manRes.headers.get("access-control-allow-origin"), "*");

  const cfgRes = await handleRequest(new Request("https://addon.test/configure"));
  assert.equal(cfgRes.status, 200);
  const cfgHtml = await cfgRes.text();
  assert.ok(cfgHtml.includes("manifest.json"));
  console.log("[PASS] Protocol tests (/manifest.json, /configure, CORS)");

  // 4. Live E2E Test A: Movie by IMDb ID ONLY (zero filename, zero TMDB key!)
  const mRes = await handleRequest(new Request("https://addon.test/subtitles/movie/tt1300854.json"));
  assert.equal(mRes.status, 200);
  const mData = await mRes.json();
  assert.ok(Array.isArray(mData.subtitles) && mData.subtitles.length > 0, "Expected Iron Man 3 subtitles");
  assert.ok(mData.subtitles[0].url.startsWith("https://"), "Subtitle URL must be HTTPS");
  assert.ok(mData.subtitles[0].lang, "Subtitle must include lang");
  assert.ok(mData.subtitles[0].label, "Subtitle must include label");
  console.log(`[PASS] Live Movie (tt1300854): ${mData.subtitles.length} subs | Top: ${mData.subtitles[0].label}`);

  // 5. Live E2E Test B: TV Series with S01E01 + filename extra + strict anti-mismatch
  const tvUrl = "https://addon.test/subtitles/series/tt0903747:1:1/filename=Breaking.Bad.S01E01.1080p.BluRay.x264.mkv.json";
  const tvRes = await handleRequest(new Request(tvUrl));
  assert.equal(tvRes.status, 200);
  const tvData = await tvRes.json();
  assert.ok(Array.isArray(tvData.subtitles) && tvData.subtitles.length > 0, "Expected Breaking Bad S01E01 subtitles");
  for (const s of tvData.subtitles) {
    assert.notEqual(
      checkEpisodeAlignment(s.label, 1, 1),
      -1,
      `Found wrong episode leaked into S01E01 results: ${s.label}`
    );
  }
  console.log(`[PASS] Live TV (tt0903747:1:1 + filename): ${tvData.subtitles.length} subs | Top: ${tvData.subtitles[0].label}`);

  // 6. Live E2E Test C: Configured route (SRT first + limit=10)
  const cUrl = "https://addon.test/fmt%3Dsrt_first%26lang%3Dzh_cn%26limit%3D10/subtitles/movie/tt1300854.json";
  const cRes = await handleRequest(new Request(cUrl));
  assert.equal(cRes.status, 200);
  const cData = await cRes.json();
  assert.ok(cData.subtitles.length > 0 && cData.subtitles.length <= 10);
  assert.equal(cData.subtitles[0].SubFormat, "srt");
  console.log(`[PASS] Configured Route (srt_first, limit=10): ${cData.subtitles.length} subs | Top: ${cData.subtitles[0].label}`);

  console.log("\nALL UNIT & LIVE E2E TESTS PASSED!");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
