// snapshot-rankings.js — append today's real rankings to public/data/rank-history.json
// Uses the same grading engine and league-wide power calculation as the browser.
// The front end shows week-over-week arrows only when a snapshot >= 5 days old exists.
// One entry per calendar day (ET); re-running on the same day replaces that day's entry.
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
const { seasonConfig, auxiliarySeasonMatches } = require("./src/season/catalog.js");
const CACHE = "public/data/mls-cache.json", OUT = "public/data/rank-history.json";
if (!fs.existsSync(CACHE)) { console.log("❌ Run from repo root after a fetch."); process.exit(1); }

const engine = loadEngine();
const cache = JSON.parse(fs.readFileSync(CACHE, "utf8"));
const season = seasonConfig(cache.season);
if (!season) throw Error("Rank history requires a recognized season key");

// Grading Integrity item 1: same canonical pipeline as the web app and every other build script.
const prep = loadPrep();
const sourceRows = cache.players.filter(r => r && r.n && r.t && typeof r.n === "string");
const validated = sourceRows.map(prep.validatePlayer);
const ps = validated.map(prep.preparePlayerForGrading);
const grades = engine.computeGrades(ps.filter(p => p.raw.m >= 1));

// Match the minutes-weighted live roster grade. missingRuns is source metadata,
// intentionally not carried through grading validation; use the original row.
const teamGrades = cache.standings.flatMap(s => {
  let ws = 0, wt = 0, count = 0;
  ps.forEach((p, i) => {
    if (p.raw.t !== s.team || p.raw.departed || sourceRows[i].missingRuns || !(p.raw.m > 0)) return;
    const overall = grades[p.id]?.overall;
    if (!Number.isFinite(overall)) return;
    ws += overall * p.raw.m; wt += p.raw.m; count++;
  });
  return count ? [{ abbr: s.team, overall: Math.round(ws / wt), count }] : [];
});
const teamGrade = Object.fromEntries(teamGrades.map(t => [t.abbr, t.overall]));

// Match the verified table order; omit unresolved ranks from movement data.
const { standingsRankMap } = require("./src/analytics/standings.js");
const tableRank = Object.fromEntries(standingsRankMap(cache.standings, season));

const { buildPowerRankings, POWER_RANK_METHOD, powerFormClubs } = require("./src/analytics/power-rank.mjs");
let formData = null;
try { formData = JSON.parse(fs.readFileSync("public/data/team-form-" + season.id + ".json","utf8")); } catch {}
const power = buildPowerRankings(teamGrades, cache.standings, { formData, season: season.id });
const powerRank = Object.fromEntries(power.map(t => [t.abbr, t.powerRank]));

const day = new Date(cache.generated || Date.now()).toLocaleDateString("en-CA", { timeZone: "America/New_York" }); // YYYY-MM-DD in ET
let hist = [];
try { hist = JSON.parse(fs.readFileSync(OUT, "utf8")); if (!Array.isArray(hist)) hist = []; } catch { hist = []; }
// Keep the serving file scoped to the active season; retain an independent
// history for each season so a rollover cannot import a previous week's ranks.
const seasonPath = "public/data/rank-history-" + season.id + ".json";
let sameSeason = [];
try { sameSeason = JSON.parse(fs.readFileSync(seasonPath, "utf8")); } catch {}
const byDay = new Map();
for (const h of [...(Array.isArray(sameSeason) ? sameSeason : []), ...hist]) {
  if (auxiliarySeasonMatches(h, season.id) && h.day !== day) byDay.set(h.day, h);
}
hist = [...byDay.values()];
hist.push({ season: season.id, day, date: cache.coverageRevisionAt || cache.generated || new Date().toISOString(), ratingMethod:cache.ratingMethod??null, powerMethod: POWER_RANK_METHOD, powerFormClubs: powerFormClubs(power), table: tableRank, grade: teamGrade, power: powerRank });
hist.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
hist = hist.slice(-120);
fs.writeFileSync(seasonPath, JSON.stringify(hist));
fs.writeFileSync(OUT, JSON.stringify(hist));
console.log("✅ rank-history: " + hist.length + " snapshot(s), latest " + day + " — power #1 " + (power[0]?.abbr ?? "unavailable") + ", grade #1 " + (Object.entries(teamGrade).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "unavailable") + ", table #1 " + (Object.keys(tableRank)[0] ?? "unresolved"));
