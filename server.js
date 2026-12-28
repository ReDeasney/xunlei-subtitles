/**
 * Zero-dependency Node.js 18+ HTTP Server
 * Run locally or in Docker/NAS:
 *   node server.js
 * Then add http://127.0.0.1:8787/manifest.json in EplayerX / Stremio!
 */

import http from "node:http";
import { handleRequest } from "./src/addon.js";

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || "0.0.0.0";

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || `127.0.0.1:${PORT}`;
    const proto = req.headers["x-forwarded-proto"] || "http";
    const fullUrl = `${proto}://${host}${req.url || "/"}`;
    const webReq = new Request(fullUrl, {
      method: req.method,
      headers: req.headers
    });
    const webRes = await handleRequest(webReq, process.env);
    res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    const buf = Buffer.from(await webRes.arrayBuffer());
    res.end(buf);
  } catch (err) {
    res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: err?.message || "Internal Server Error" }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Xunlei Subtitles Addon running at http://127.0.0.1:${PORT}`);
  console.log(`  Configure UI : http://127.0.0.1:${PORT}/configure`);
  console.log(`  Manifest URL : http://127.0.0.1:${PORT}/manifest.json`);
});
