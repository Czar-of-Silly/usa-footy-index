// Public, read-only operational status. Never forwards reader inputs, needs no
// token, and does not publish or fetch candidate sporting data.
import { latestRefreshAttempt } from "../../src/data/refresh-attempt.mjs";
import { CURRENT_SEASON, seasonConfig } from "../../src/season/catalog.js";

const GITHUB_RUNS = "https://api.github.com/repos/Czar-of-Silly/usa-footy-index/actions/workflows/update-data.yml/runs?branch=main&per_page=10";
const response = (data,seconds) => new Response(JSON.stringify(data),{headers:{
  "Content-Type":"application/json; charset=utf-8",
  "Cache-Control":"public, max-age="+seconds,
}});

export async function onRequestGet(context) {
  const {request} = context;
  // Normalize the cache key to avoid every query string costing an upstream hit.
  const key = new Request(new URL("/api/refresh-status",request.url));
  const cache = globalThis.caches?.default;
  try {
    const hit = await cache?.match(key);
    if (hit) return hit;
  } catch { /* A failed cache lookup must not break the page. */ }
  let status={available:false,attempt:null};
  try {
    const result = await fetch(GITHUB_RUNS,{
      headers:{Accept:"application/vnd.github+json","User-Agent":"USA-Footy-Index-Data-Status"},
      signal:AbortSignal.timeout(4500),
    });
    if (result.ok) status=latestRefreshAttempt(await result.json(),seasonConfig(CURRENT_SEASON));
  } catch { /* Status unavailable is not a failed workflow. */ }
  const result=response(status,status.available?600:120);
  if (cache && typeof context.waitUntil==="function") {
    context.waitUntil(Promise.resolve().then(()=>cache.put(key,result.clone())).catch(()=>{}));
  }
  return result;
}
