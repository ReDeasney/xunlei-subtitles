import { handleRequest } from "./src/addon.js";

export default {
  async fetch(request, env) {
    const start = Date.now();
    const url = new URL(request.url);
    const response = await handleRequest(request, env);
    console.log(
      JSON.stringify({
        event: "http_request",
        method: request.method,
        path: url.pathname,
        status: response.status,
        durationMs: Date.now() - start
      })
    );
    return response;
  }
};
