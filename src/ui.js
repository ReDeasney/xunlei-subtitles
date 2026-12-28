/**
 * Web Configuration & Live Tester UI served at `/` and `/configure`.
 */

export function renderConfigureHtml(origin) {
  const safeOrigin = String(origin || "").replace(/\/+$/, "");
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>迅雷字幕插件 · EplayerX / Stremio Subtitle Addon</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh;
    background: radial-gradient(circle at 20% 0%, #172033 0%, #0b0e15 55%, #07090e 100%);
    color: #f1f5f9;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    padding: 36px 20px 64px;
  }
  .wrap { max-width: 780px; margin: 0 auto; }
  .hero { margin-bottom: 24px; }
  .badge {
    display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: 0.06em;
    color: #38bdf8; background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.28);
    padding: 4px 10px; border-radius: 999px; margin-bottom: 10px;
  }
  h1 { font-size: 28px; font-weight: 800; color: #fff; }
  .sub { color: #94a3b8; font-size: 14px; margin-top: 8px; line-height: 1.6; }
  .card {
    background: rgba(255,255,255,0.035); border: 1px solid rgba(255,255,255,0.09);
    border-radius: 16px; padding: 20px 22px; margin-bottom: 18px;
  }
  .card h2 { font-size: 16px; font-weight: 700; margin-bottom: 14px; color: #f8fafc; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  @media (max-width: 640px) { .grid { grid-template-columns: 1fr; } }
  label { display: block; font-size: 13px; color: #cbd5e1; margin-bottom: 6px; font-weight: 600; }
  select, input {
    width: 100%; background: rgba(0,0,0,0.45); border: 1px solid rgba(255,255,255,0.14);
    color: #f8fafc; padding: 10px 12px; border-radius: 10px; font-size: 14px; outline: none;
  }
  select:focus, input:focus { border-color: #38bdf8; }
  .url-box {
    display: flex; gap: 10px; align-items: center; margin-top: 8px;
  }
  .url-box input { font-family: Consolas, monospace; font-size: 13px; color: #38bdf8; }
  button {
    background: #38bdf8; color: #08101c; border: none; border-radius: 10px;
    padding: 10px 18px; font-weight: 700; font-size: 14px; cursor: pointer; white-space: nowrap;
  }
  button:hover { background: #7dd3fc; }
  button.secondary { background: rgba(255,255,255,0.1); color: #f8fafc; }
  button.secondary:hover { background: rgba(255,255,255,0.18); }
  .hint { font-size: 12.5px; color: #94a3b8; margin-top: 10px; line-height: 1.6; }
  .results { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; }
  .item {
    display: flex; justify-content: space-between; align-items: center; gap: 12px;
    background: rgba(0,0,0,0.32); border: 1px solid rgba(255,255,255,0.07);
    border-radius: 10px; padding: 10px 14px; font-size: 13px;
  }
  .item a { color: #38bdf8; text-decoration: none; font-weight: 600; white-space: nowrap; }
  .footer { text-align: center; color: #64748b; font-size: 12.5px; margin-top: 26px; }
  .footer a { color: #94a3b8; }
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <span class="badge">EplayerX · Stremio · Omni · Harbor</span>
    <h1>迅雷智能字幕插件 (Xunlei Subtitles)</h1>
    <p class="sub">免登录、免 Token 直连迅雷云端海量 ASS/SRT 字幕库。内置 Cinemeta + Wikidata 零配置中英文片名识别、剧集防串集过滤、片长吻合度打分与双语/特效字幕优先排序。</p>
  </div>

  <div class="card">
    <h2>1. 偏好配置</h2>
    <div class="grid">
      <div>
        <label for="fmt">字幕格式偏好</label>
        <select id="fmt">
          <option value="ass_first" selected>ASS / SSA 特效优先（推荐）</option>
          <option value="srt_first">SRT 纯文本优先</option>
          <option value="any">不限格式（仅按匹配度）</option>
        </select>
      </div>
      <div>
        <label for="lang">语言与双语偏好</label>
        <select id="lang">
          <option value="bilingual" selected>简英/繁英双语优先（推荐）</option>
          <option value="zh_cn">简体中文优先</option>
          <option value="zh_tw">繁体中文优先</option>
          <option value="en">英文字幕优先</option>
        </select>
      </div>
      <div>
        <label for="strict">剧集防串集过滤</label>
        <select id="strict">
          <option value="1" selected>开启（严格过滤串集字幕）</option>
          <option value="0">关闭（返回全部候选）</option>
        </select>
      </div>
      <div>
        <label for="limit">最大返回条数</label>
        <input id="limit" type="number" min="5" max="80" value="30" />
      </div>
    </div>
  </div>

  <div class="card">
    <h2>2. 复制插件地址并添加到 EplayerX / Stremio</h2>
    <div class="url-box">
      <input id="manifestUrl" readonly value="${safeOrigin}/manifest.json" />
      <button id="copyBtn">复制地址</button>
    </div>
    <p class="hint">
      <strong>EplayerX 添加方法：</strong>打开 <code>设置 → 字幕 → 字幕插件</code>，粘贴上方 <code>manifest.json</code> 地址并点击「添加」即可。
    </p>
  </div>

  <div class="card">
    <h2>3. 在线测搜验证</h2>
    <div class="grid" style="margin-bottom:10px;">
      <div>
        <label for="tType">媒体类型</label>
        <select id="tType">
          <option value="movie">电影 (movie)</option>
          <option value="series">剧集 (series)</option>
        </select>
      </div>
      <div>
        <label for="tId">IMDb / TMDB ID（剧集支持 :季:集）</label>
        <input id="tId" value="tt1300854" placeholder="如 tt1300854 或 tt0903747:1:1" />
      </div>
    </div>
    <div class="url-box">
      <input id="tFile" placeholder="可选文件名，如 Iron.Man.3.2013.2160p.BluRay.mkv" />
      <button id="testBtn" class="secondary">立即测试</button>
    </div>
    <div id="testOut" class="results"></div>
  </div>

  <div class="footer">
    Open-Source MIT · <a href="https://github.com/ReDeasney/xunlei-subtitles" target="_blank">ReDeasney/xunlei-subtitles</a>
  </div>
</div>
<script>
const ORIGIN = window.location.origin;
function buildManifestUrl() {
  const fmt = document.getElementById('fmt').value;
  const lang = document.getElementById('lang').value;
  const strict = document.getElementById('strict').value;
  const limit = document.getElementById('limit').value || '30';
  const isDefault = fmt === 'ass_first' && lang === 'bilingual' && strict === '1' && limit === '30';
  const url = isDefault
    ? ORIGIN + '/manifest.json'
    : ORIGIN + '/' + encodeURIComponent('fmt=' + fmt + '&lang=' + lang + '&strict=' + strict + '&limit=' + limit) + '/manifest.json';
  document.getElementById('manifestUrl').value = url;
  return url;
}
['fmt','lang','strict','limit'].forEach(id => document.getElementById(id).addEventListener('change', buildManifestUrl));
buildManifestUrl();

document.getElementById('copyBtn').addEventListener('click', async () => {
  const url = buildManifestUrl();
  try { await navigator.clipboard.writeText(url); } catch {}
  const btn = document.getElementById('copyBtn');
  btn.textContent = '已复制 ✓';
  setTimeout(() => btn.textContent = '复制地址', 1500);
});

document.getElementById('testBtn').addEventListener('click', async () => {
  const out = document.getElementById('testOut');
  out.innerHTML = '<div class="hint">正在向迅雷云端字幕库请求匹配结果...</div>';
  const t = document.getElementById('tType').value;
  const id = document.getElementById('tId').value.trim();
  const fn = document.getElementById('tFile').value.trim();
  const mUrl = buildManifestUrl().replace(/\\/manifest\\.json$/, '');
  const reqUrl = fn
    ? mUrl + '/subtitles/' + encodeURIComponent(t) + '/' + encodeURIComponent(id) + '/filename=' + encodeURIComponent(fn) + '.json'
    : mUrl + '/subtitles/' + encodeURIComponent(t) + '/' + encodeURIComponent(id) + '.json';
  try {
    const resp = await fetch(reqUrl);
    const data = await resp.json();
    const list = data.subtitles || [];
    if (!list.length) {
      out.innerHTML = '<div class="hint">未找到匹配字幕，请检查 ID 或补充文件名。</div>';
      return;
    }
    out.innerHTML = '<div class="hint">共命中 ' + list.length + ' 条字幕（展示前 8 条）：</div>' + list.slice(0, 8).map(s =>
      '<div class="item"><span>' + s.label.replace(/</g,'&lt;') + '</span><a href="' + s.url + '" target="_blank">下载</a></div>'
    ).join('');
  } catch (e) {
    out.innerHTML = '<div class="hint">请求失败：' + e.message + '</div>';
  }
});
</script>
</body>
</html>`;
}
