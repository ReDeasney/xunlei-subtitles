import { handleRequest } from "../src/addon.js";

export const config = {
  runtime: "edge"
};

export default async function handler(request) {
  return handleRequest(request, {
    TMDB_API_KEY: typeof process !== "undefined" && process.env ? process.env.TMDB_API_KEY : ""
  });
}
