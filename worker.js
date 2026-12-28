import { handleRequest } from "./src/addon.js";

export default {
  async fetch(request, env) {
    return handleRequest(request, env);
  }
};
