#!/usr/bin/env node
/**
 * USA Footy Index — Ask USFI context builder
 *
 * Extracts the REAL grading engine (pct/normPos/computeGrades) straight out of
 * public/index.html, runs it against public/data/mls-cache.json, and distills
 * everything the chatbot needs into a compact public/data/ask-context.json:
 *
 *   - standings (both conferences)
 *   - leaders: top scorers, assists, tacklers; top 10 by Overall per position
 *   - full player index: [name, team, pos, overall, goals, primary assists, tackles, mins]
 *     for every player with minutes — so the bot can answer about ANYONE
 *
 * Because the engine is extracted from the shipped page, the bot's grades are
 * always identical to what visitors see — engine changes propagate on the
 * next run automatically. Run from repo root (in the Action, after fetch).
 */

// Phase 5.3: the engine lives in src/grading/engine.mjs (canonical). Loaded synchronously via createRequire
// (Node ≥ 22.12 supports require(esm)); falls back to extracting from a source file for older Node.
function loadEngine() {
  const { createRequire } = require("module");
  try { const e = createRequire(__filename)("./src/grading/engine.mjs"); if (e && e.computeGrades) return e; } catch (err) { /* older Node: fall through */ }
  const fs = require("fs");
  const src = fs.readFileSync("src/grading/engine.mjs", "utf8").replace(/^export\s+/gm, "");
  const extract = (fn) => { const i = src.indexOf("function " + fn + "("); if (i < 0) throw new Error(fn + " not found"); let d = 0, j = src.indexOf("{", i); for (let k = j; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}") { d--; if (d === 0) return src.slice(i, k + 1); } } };
  return eval(extract("pct") + "\n" + extract("normPos") + "\n" + extract("toG") + "\n" + extract("computeGrades") + "\n;({pct,normPos,computeGrades})");
}
// Grading Integrity item 1: the canonical validate+prepare pipeline lives in src/grading/prepare-player.mjs
// — the SAME transformation the web app uses, so this script's grades can never silently diverge
// from what visitors see. Loaded synchronously via createRequire, same pattern as loadEngine() above.
function loadPrep() {
  const { createRequire } = require("module");
  try { const p = createRequire(__filename)("./src/grading/prepare-player.mjs"); if (p && p.preparePlayerForGrading) return p; } catch (err) { /* older Node: fall through */ }
  const fs = require("fs");
  const engineSrc = fs.readFileSync("src/grading/engine.mjs", "utf8").replace(/^export\s+/gm, "");
  const prepSrc = fs.readFileSync("src/grading/prepare-player.mjs", "utf8").replace(/^import[^\n]*\n/gm, "").replace(/^export\s+/gm, "");
  const extractFrom = (src, fn) => { const i = src.indexOf("function " + fn + "("); if (i < 0) throw new Error(fn + " not found"); let d = 0, j = src.indexOf("{", i); for (let k = j; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}") { d--; if (d === 0) return src.slice(i, k + 1); } } };
  const extractConst = (src, name) => { const m = src.match(new RegExp("const " + name + "=[^\\n]*;")); if (!m) throw new Error(name + " not found"); return m[0]; };
  const code = extractFrom(engineSrc, "normPos") + "\n" + extractConst(prepSrc, "safeNum") + "\n" + extractFrom(prepSrc, "validatePlayer") + "\n" + extractFrom(prepSrc, "preparePlayerForGrading") + "\n;({safeNum,validatePlayer,preparePlayerForGrading})";
  return eval(code);
}

const fs = require("fs");
const { refreshRevision, refreshHash } = require("./src/data/refresh-integrity.js");
const { seasonConfig, auxiliarySeasonMatches, divisionFor } = require("./src/season/catalog.js");

const { rankMlsStandings } = require("./src/analytics/standings.js");
const { recentFinals } = require("./src/data/ask-record.mjs");
const CACHE = "public/data/mls-cache.json";
const OUT = "public/data/ask-context.json";
if (!fs.existsSync(CACHE)) { console.log("❌ Run from repo root after a fetch."); process.exit(1); }

const engine = loadEngine();

const cache = JSON.parse(fs.readFileSync(CACHE, "utf8"));
const season = seasonConfig(cache.season);
if (!season) throw Error("Ask context requires a recognized season key");
const prep = loadPrep();
const sources = cache.players.filter(r => r && r.n && r.t && typeof r.n === "string" && (r.m || 0) > 0);
const validated = sources.map(prep.validatePlayer);
const ps = validated.map(prep.preparePlayerForGrading);
const grades = engine.computeGrades(ps);

const rated = ps.filter(p => grades[p.id] && Number.isFinite(grades[p.id].overall));
const primaryAssists = new Map(ps.map((p,i)=>[p.id,sources[i]?.assistSrc!=="unknown" && Number.isSafeInteger(sources[i]?.as) ? sources[i].as : null]));
const row = p => [p.raw.n, p.raw.t, p.pos, Math.round(grades[p.id].overall), p.raw.g, primaryAssists.get(p.id), p.raw.tk, p.raw.m];

const leadersByPos = {};
for (const pos of ["Forward", "Midfielder", "Defender", "GK"]) {
  leadersByPos[pos] = rated.filter(p => (pos === "GK" ? p.isGK : p.pos === pos) && p.raw.m >= 450)
    .sort((a, b) => grades[b.id].overall - grades[a.id].overall).slice(0, 10).map(row);
}
const topBy = (k, n = 5) => rated.filter(p => (p.raw[k] || 0) > 0)
  .sort((a, b) => (b.raw[k] || 0) - (a.raw[k] || 0)).slice(0, n).map(row);

// The separately updated, verified playoff record is read by the endpoint.
const recentResults = recentFinals(cache.matches, season.id);

// transfers: arrivals from the article engine's confirmed list, departures
// from the cache's departed-player lifecycle. newsroom: approved articles.
let transfers = { arrivals: [], departures: [] };
try {
  const st = JSON.parse(fs.readFileSync("public/data/articles-state.json", "utf8"));
  if (auxiliarySeasonMatches(st, season.id)) {
    const pt = st.playerTeams || {};
    transfers.arrivals = (st.announced || []).map(n => [n, (pt[n] && pt[n].t) || null]).filter(a => a[1]);
  }
} catch (e) {}
transfers.departures = (cache.players || []).filter(p => p && p.departed && p.n).map(p => [p.n, p.t]).slice(0, 40);

let newsroom = [];
try {
  const arts = JSON.parse(fs.readFileSync("public/data/articles.json", "utf8"));
  newsroom = (Array.isArray(arts) ? arts : [])
    .filter(a => auxiliarySeasonMatches(a, season.id) && a.status === "approved" && a.headline)
    .sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")))
    .slice(0, 10)
    .map(a => [String(a.created || "").slice(0, 10), a.kicker || "", a.headline, a.dek || ""]);
} catch (e) {}

const namesById=new Map(cache.players.filter(p=>p.sportecId).map(p=>[p.sportecId,p]));
const {clubSeasonRecord}=require("./src/ui/club-season.mjs");
const recordPlayers=new Map([...namesById].map(([id,p])=>[id,{name:p.n,team:p.t,departed:p.departed,rosterConfirmed:!p.missingRuns}]));
const clubScoring={};
for(const standing of cache.standings||[]){
  if(cache.clubSeasonStats?.season!==season.id||!Array.isArray(cache.clubSeasonStats.clubs?.[standing.team]))continue;
  const club=clubSeasonRecord(standing.team,season.id,cache.standings,cache.clubSeasonStats,recordPlayers);
  clubScoring[standing.team]={goals:club.totalGoals,primaryAssists:club.totalAssists,topScorers:club.leaders.map(p=>[p.name,p.g]),
    stints:[...club.byId.values()].map(r=>[namesById.get(r.id)?.n??r.name,r.g,r.a,r.games]).filter(r=>r[0])};
}

const ctx = {
  generated: new Date().toISOString(),
  dataAsOf: cache.generated || null,
  dataRevision: refreshRevision(cache),
  inputHash: refreshHash(cache),
  formatVersion: 2,
  season: season.id,
  seasonLabel: season.label,
  note: "grades: 0-99 scale computed by the USA Footy Index engine; player rows are [name, team, position, overall, goals, primary assists (excludes secondary; null means unknown), tackles, minutes]; leagueRank is league-wide, not a conference seed (null means unresolved); recentResults covers regular-season finals only, rows are [ET date, homeTeam, homeGoals, awayGoals, awayTeam], newest first; transfers holds confirmed arrivals/departures as [name, team]; newsroom rows are [date, kicker, headline, dek] from the Index's own published articles",
  standings: rankMlsStandings(cache.standings,season).map(s => ({ leagueRank:s.rankUnresolved?null:s.rank, team: s.team, name: s.name, conf: season.table === "conferences" ? s.conf : undefined, division: divisionFor(season.id, s.team) || undefined, pts: s.pts, w: s.w, d: s.d, l: s.l, gf: s.gf, ga: s.ga })),
  recentResults,
  transfers,
  newsroom,
  topRatedByPosition: leadersByPos,
  topScorers: topBy("g"),
  topAssists: rated.filter(p=>primaryAssists.get(p.id)>0).sort((a,b)=>primaryAssists.get(b.id)-primaryAssists.get(a.id)).slice(0,5).map(row),
  topTacklers: topBy("tk"),
  rosterNamesByClub: Object.fromEntries((cache.standings||[]).map(s=>[s.team,cache.players.filter(p=>p.t===s.team&&!p.departed&&!p.missingRuns).map(p=>p.n)])),
  clubScoring,
  players: rated.map(row)
};
fs.writeFileSync(OUT, JSON.stringify(ctx));
const kb = (fs.statSync(OUT).size / 1024).toFixed(1);
console.log("✅ " + OUT + " written (" + kb + " KB, " + rated.length + " graded players)");
