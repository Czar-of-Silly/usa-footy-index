// Strict scheduled-publish gate. Existing snapshots remain readable without this metadata.
const fs = require("node:fs"), path = require("node:path");
const { isDeepStrictEqual } = require("node:util");
const { requireFeedSeason } = require("./src/data/feed-season.js");
const { refreshRevision, refreshHash, assertAsaCoverage, assertResultsAndForm } = require("./src/data/refresh-integrity.js");

const { assertPublishedMarket } = require("./src/data/market-refresh-integrity.js");
const { assertRefreshSources } = require("./src/data/refresh-source-integrity.js");

function validateRefreshBundle(dir, baselineDir) {
  const read = file => JSON.parse(fs.readFileSync(path.join(dir,file),"utf8"));
  const cache = read("mls-cache.json"), scope = requireFeedSeason(), season = scope.id;
  if (cache.season !== season || !isDeepStrictEqual(cache,read("mls-cache-"+season+".json")))
    throw new Error("Current and season-tagged caches do not match");
  const asa = assertAsaCoverage(cache);
  const reported = cache.sourceCoverage?.asa;
  if (reported?.eligible !== asa.eligible || ["goalsAdded","xPass"].some(k=>reported[k]?.count !== asa[k].count))
    throw new Error("ASA coverage metadata does not match the published player rows");
  assertResultsAndForm(cache,read("regular-season-results-"+season+".json"),read("team-form-"+season+".json"));

  const scoring = cache.clubSeasonStats;
  if (scoring?.season !== season || Object.keys(scoring.clubs || {}).length !== cache.standings.length ||
      cache.standings.some(s=>!Array.isArray(scoring.clubs[s.team]) ||
        (s.w+s.d+s.l > 0 && !scoring.clubs[s.team].some(r=>Number.isInteger(r.games) && r.games>0))))
    throw new Error("Club scoring ledger lacks verified evidence for the current standings");

  const ask = read("ask-context.json"), routes = read("routes.json"), rankHistory = read("rank-history.json");
  if (ask.season !== season || ask.dataAsOf !== cache.generated || ask.dataRevision !== refreshRevision(cache) ||
      ask.inputHash !== refreshHash(cache) || !ask.players?.length)
    throw new Error("Ask USFI context is stale or was built from a different cache");
  if (routes.season !== season || routes.generated !== cache.generated || !Object.keys(routes.players || {}).length ||
      Object.keys(routes.teams || {}).length !== cache.standings.length)
    throw new Error("Route metadata is stale or incomplete");
  if (!isDeepStrictEqual(rankHistory,read("rank-history-"+season+".json")))
    throw new Error("Current and season-tagged ranking histories do not match");
  const rank = Array.isArray(rankHistory) && rankHistory.filter(r=>r.season===season).at(-1);
  if (!rank || rank.date !== refreshRevision(cache) || rank.ratingMethod !== (cache.ratingMethod ?? null) ||
      Object.keys(rank.power || {}).length !== cache.standings.length)
    throw new Error("Ranking history is stale or incomplete");
  if (baselineDir) {
    const prior = file => JSON.parse(fs.readFileSync(path.join(baselineDir,file),"utf8"));
    const previous = prior("mls-cache.json");
    assertPublishedMarket(cache,read("market-values-cache.json"),previous,prior("market-values-cache.json"));
    assertRefreshSources(cache,{previous,priorGuide:prior("salary-cache.json"),
      guide:read("salary-cache.json"),stats:read("stats-cache.json"),roster:read("rosters-cache.json"),season:scope});
  }
  return season;
}

if (require.main === module) {
  try { console.log("Verified coherent publish bundle for season " + validateRefreshBundle(process.argv[2] || "public/data", process.argv[3])); }
  catch(e) { console.error("Refresh not publishable: " + e.message); process.exitCode=1; }
}
module.exports = { validateRefreshBundle };
