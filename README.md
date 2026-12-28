<div align="center">

# Xunlei Subtitles · 迅雷智能字幕插件

**零依赖、免登录、免 API Key 的跨平台迅雷云端在线字幕服务**  
一套开源代码同时兼容 **EplayerX / Stremio / Omni / Harbor（`manifest.json` 协议）** 与 **WWPlayer Nexus（客户端 JS 模块）**

![License](https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square)
![Dependencies](https://img.shields.io/badge/Dependencies-Zero-34D399?style=flat-square)
![Platforms](https://img.shields.io/badge/EplayerX%20%7C%20Stremio%20%7C%20WWPlayer-Supported-A78BFA?style=flat-square)
![Hosting](https://img.shields.io/badge/Cloudflare%20Workers%20%7C%20Vercel%20%7C%20Docker-Free%20Tier-F59E0B?style=flat-square)

</div>

---

## 核心特性

- **100% 免费零依赖**：纯标准 Web Fetch API 编写，`node_modules` 为空，可直接免费部署到 **Cloudflare Workers**（免费额度 10 万次/天，免绑卡）、**Vercel** 或 **Docker / 本机 Node**。
- **免登录、免 Token 直连迅雷海量字幕库**：自动返回官方 HTTPS 字幕直链（不消耗你的服务器流量），全面覆盖电影、美剧、日漫、韩剧、港剧的 ASS / SSA / SRT / VTT 字幕。
- **零配置中英文片名自动补全**：自动并发查询 **Cinemeta**（IMDb ID → 英文原名、年份、正片时长）+ **Wikidata**（IMDb/TMDB ID → 中文译名），并支持可选环境变量 `TMDB_API_KEY` 进一步增强精准度。
- **智能排序与防串集**：
  - 剧集严格防串集过滤（支持 `S01E02`、`1x02`、`第2集`、多集区间等格式）；
  - 正片时长吻合度打分（与片长误差 ≤ 45 秒自动标 `⏱` 置顶）；
  - 默认 **ASS 特效 + 简英/繁英双语优先**，支持在内置网页配置页 `/configure` 自由切换。

---

## 开箱即用（公网演示实例）

不想自己部署的话，可以直接复制下方基于 Cloudflare Workers 托管的免费公网实例到 **EplayerX / Stremio / Omni / Harbor**：

- **Manifest 插件地址**：`https://xunlei-subtitles.redeasney.workers.dev/manifest.json`
- **图形化配置与在线测搜页**：https://xunlei-subtitles.redeasney.workers.dev/configure

*(如需长期高并发使用或分享给大量群友，仍建议按下方方案 1 分钟免费部署一份专属实例。)*

---

## 免费部署方案（任选其一，全部 0 元）

### 方案一：Vercel 一键免费部署（最简单 · 1 分钟搞定）

点击下方按钮，登录 GitHub 后直接部署，部署完成即获得专属永久免费 HTTPS 域名：

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FReDeasney%2Fxunlei-subtitles)

部署完成后，你的插件地址即为：
```text
https://<你的项目名>.vercel.app/manifest.json
```
访问 `https://<你的项目名>.vercel.app/configure` 可打开图形化配置与在线测搜页。

---

### 方案二：Cloudflare Workers 免费部署（全球加速 · 每天 10 万次免费）

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/ReDeasney/xunlei-subtitles)

或本地终端两行命令直接部署：
```bash
git clone https://github.com/ReDeasney/xunlei-subtitles.git
cd xunlei-subtitles
npx wrangler deploy
```
部署完成后获得：`https://xunlei-subtitles.<你的子域>.workers.dev/manifest.json`

---

### 方案三：本机 / NAS 零安装直接运行（Node.js 18+ 或 Docker）

**Node.js 直接启动（无需 `npm install`）：**
```bash
git clone https://github.com/ReDeasney/xunlei-subtitles.git
cd xunlei-subtitles
node server.js
```
启动后直接在 EplayerX 添加：`http://127.0.0.1:8787/manifest.json`（或局域网 `http://<NAS-IP>:8787/manifest.json`）。

**Docker Compose（群晖 / 飞牛 / 极空间 / VPS）：**
```bash
docker compose up -d
```

---

## 在播放器中使用

### EplayerX
1. 打开 **设置 → 字幕 → 字幕插件**；
2. 在地址栏粘贴你的 `https://<你的域名>/manifest.json`（或本机 `http://127.0.0.1:8787/manifest.json`）；
3. 名称可填 `迅雷字幕`（可选），点击 **添加** 即可；播放影片时会自动向插件请求匹配的 ASS/SRT 双语字幕。

### Stremio / Omni / Harbor
在插件管理（Addons）搜索栏粘贴 `manifest.json` 地址回车安装，或直接访问 `/configure` 页面自定义偏好后复制链接。

### WWPlayer Nexus（客户端原生 JS 模块）
无需部署服务端！直接导入仓库内置的客户端模块：
- 文件路径：[`wwplayer/wwplayer-xunlei-subtitles.js`](./wwplayer/wwplayer-xunlei-subtitles.js)
- Raw 链接：`https://raw.githubusercontent.com/ReDeasney/xunlei-subtitles/main/wwplayer/wwplayer-xunlei-subtitles.js`

---

## 接口说明与自定义参数

| 路径 | 说明 |
| :--- | :--- |
| `GET /` 或 `GET /configure` | 暗色 Web 配置面板与在线字幕测搜页 |
| `GET /manifest.json` | 默认偏好（ASS + 双语优先、严格防串集、最多 30 条） |
| `GET /{config}/manifest.json` | 自定义偏好（如 `/fmt%3Dsrt_first%26lang%3Dzh_cn%26limit%3D20/manifest.json`） |
| `GET /subtitles/{type}/{id}.json` | 按 IMDb ID（`tt1300854`、`tt0903747:1:1`）或 TMDB ID（`tmdb:68721`）检索字幕 |
| `GET /subtitles/{type}/{id}/{extra}.json` | 支持附加 `filename=...&videoSize=...&videoHash=...` 精准匹配发布组与集数 |
| `GET /health` | 健康检查 |

### 可选环境变量
| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `8787` | Node.js / Docker 监听端口 |
| `TMDB_API_KEY` | 空（可选） | 不填亦可免费使用 Cinemeta + Wikidata；填写后可额外获取更全的 TMDB 中文译名与单集片长 |

---

## 本地测试

```bash
node test/test.mjs
```

## License

[MIT License](./LICENSE)
