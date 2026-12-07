// build-routes.js — emits current routes, archive player indexes and sitemap from the caches.
// Grades are computed with the live engine (same extraction as build-ask-context.js).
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
const { leagueMatches } = require("./src/data/playoffs.js");
const { buildPowerRankings } = require("./src/analytics/power-rank.mjs");
const { isUpcomingFixture } = require("./src/data/scheduled-fixtures.mjs");
const { recordedGoalCount } = require("./src/ui/season-comparison.mjs");
const { hasPlayed, playerDisplayMetrics } = require("./src/ui/player-display.mjs");
const SITE = "https://usfootyindex.com";

async function main() {
  const { slugify, playerSlugIndex } = await import("./src/routing/routes.mjs");
  const { AVAILABLE_SEASONS, CURRENT_SEASON, seasonCacheFile, seasonRouteFile } = await import("./src/analytics/archive.mjs");
  const prep = loadPrep();
  const sourceRows = players => players.filter(r => r && r.n && r.t && typeof r.n === "string");
  const archivesOnly = process.argv.includes("--archives-only");
  const currentCache = "public/data/" + seasonCacheFile(CURRENT_SEASON);
  if (!archivesOnly && !fs.existsSync(currentCache)) throw new Error("Run from repo root after a fetch.");

  for (const season of AVAILABLE_SEASONS) {
    if (season === CURRENT_SEASON) continue;
    const archive = JSON.parse(fs.readFileSync("public/data/" + seasonCacheFile(season), "utf8"));
    if (archive.season !== season || !archive.players?.length) throw new Error("Missing or mislabeled " + season + " archive rows.");
    const { fromSlug } = playerSlugIndex(sourceRows(archive.players).map(prep.validatePlayer), p => p.n, p => p.t, (_, i) => i);
    // The edge needs only names, never current or archived grades/stats/headshots.
    const players = Object.fromEntries(Object.entries(fromSlug).map(([slug, p]) => [slug, p.n]));
    fs.writeFileSync("public/data/" + seasonRouteFile(season), JSON.stringify({ season, players }) + "\n");
    console.log("✅ " + season + " archive routes: " + Object.keys(players).length + " players");
  }
  if (!archivesOnly) buildCurrentRoutes({ slugify, playerSlugIndex, sourceRows, prep, currentCache, currentSeason: CURRENT_SEASON, currentRoutes: seasonRouteFile(CURRENT_SEASON) });
}

function buildCurrentRoutes({ slugify, playerSlugIndex, sourceRows, prep, currentCache, currentSeason, currentRoutes }) {
const engine = loadEngine();
const MLS_TEAMS = (() => { try { return require("module").createRequire(__filename)("./src/data/teams.mjs").MLS_TEAMS; } catch (e) { const t = require("fs").readFileSync("src/data/teams.mjs", "utf8"); const m = t.match(/const MLS_TEAMS = \[([\s\S]*?)\];/); return m ? eval("[" + m[1] + "]") : []; } })();
const cache = JSON.parse(fs.readFileSync(currentCache, "utf8"));
if (cache.season !== currentSeason || !cache.players?.length) throw new Error("Missing or mislabeled " + currentSeason + " current-season rows.");

const rawPlayers = sourceRows(cache.players);
const ps = rawPlayers.map(prep.validatePlayer).map(prep.preparePlayerForGrading);
const grades = engine.computeGrades(ps.filter(p => p.raw.m >= 1));
const teamName = {};
for (const t of MLS_TEAMS) teamName[t.abbr] = t.name;
for (const s of cache.standings || []) if (!teamName[s.team]) teamName[s.team] = s.name;

const standings = cache.standings || [];
const weighted = new Map();
const metadata = new Map();
ps.forEach((p, i) => {
  const source = rawPlayers[i], r = p.raw, g = grades[p.id];
  const display = playerDisplayMetrics(source, true);
  const rated = hasPlayed(display) && Number.isFinite(g?.overall);
  const clubStatus = r.departed ? "departed" : source.missingRuns ? "unconfirmed" : "current";
  metadata.set(p.id, {
    n: r.n, t: r.t, tn: teamName[r.t] || r.t, pos: p.pos, g: rated ? Math.round(g.overall) : null,
    gl: recordedGoalCount(source.g), as: source.assistSrc === "unknown" ? null : recordedGoalCount(source.as),
    m: display.mins, h: r.localHeadshot || null, prov: (r.m || 0) < 450, clubStatus,
  });
  if (clubStatus !== "current" || !rated) return;
  const team = weighted.get(r.t) ?? { sum: 0, mins: 0, count: 0 };
  team.sum += g.overall * display.mins;
  team.mins += display.mins;
  team.count++;
  weighted.set(r.t, team);
});
const { fromSlug } = playerSlugIndex(ps, p => p.raw.n, p => p.raw.t);
const players = Object.fromEntries(Object.entries(fromSlug).map(([slug,p]) => [slug, metadata.get(p.id)]));

// Same minutes-weighted live roster grade and league-wide power formula as
// the browser and snapshots. Retained, unconfirmed roster rows are not current.
const teams = {};
const teamGrades = standings.flatMap(s => {
  const team = weighted.get(s.team);
  return team ? [{ abbr:s.team, count:team.count, overall:Math.round(team.sum/team.mins) }] : [];
});
const teamGrade = new Map(teamGrades.map(t => [t.abbr,t.overall]));
const matches = leagueMatches(cache.matches, currentSeason);
let formData = null;
try { formData = JSON.parse(fs.readFileSync("public/data/team-form-" + currentSeason + ".json", "utf8")); } catch {}
const powerRank = new Map(buildPowerRankings(teamGrades, standings, { formData, season:currentSeason }).map(t => [t.abbr,t.powerRank]));
for (const s of standings) { const name = teamName[s.team] || s.name; teams[slugify(name)] = { abbr: s.team, name, conf: s.conf, g: teamGrade.get(s.team) ?? null, pts: s.pts, rank: powerRank.get(s.team) ?? null, logo: s.logo || null }; }
for (const t of MLS_TEAMS) { const slug = slugify(t.name); if (!teams[slug]) teams[slug] = { abbr: t.abbr, name: t.name, conf: t.conf || null, g: null, pts: null, rank: null, logo: null }; }

const now = Date.now(), clubs = new Set(Object.values(teams).map(t => t.abbr));
const fixtures = matches.filter(m => isUpcomingFixture(m, now) && clubs.has(m.home) && clubs.has(m.away))
  .sort((a, b) => Date.parse(a.date)-Date.parse(b.date) || String(a.id).localeCompare(String(b.id)))
  .map(m => ({ id: m.id, home: m.home, away: m.away, date: m.date, status: m.status }));
fs.writeFileSync("public/data/" + currentRoutes, JSON.stringify({ generated: cache.generated, season: cache.season, players, teams, fixtures }));

// sitemap: sections + teams + rated players
const lastmod = (cache.generated || new Date().toISOString()).slice(0, 10);
const urls = [["/", "daily", "1.0"], ["/players", "daily", "0.9"], ["/teams", "daily", "0.9"], ["/power-rankings", "daily", "0.9"], ["/leaders", "daily", "0.8"], ["/values", "weekly", "0.7"], ["/positions", "weekly", "0.7"], ["/compare", "weekly", "0.6"], ["/trade-machine", "weekly", "0.6"], ["/ask", "weekly", "0.6"], ["/season-ratings", "weekly", "0.6"], ["/defense", "weekly", "0.6"], ["/passing", "weekly", "0.6"], ["/methodology", "weekly", "0.7"], ["/matchups", "daily", "0.8"], ["/playoffs", "daily", "0.8"]];
for (const slug of Object.keys(teams)) urls.push(["/teams/" + slug, "daily", "0.8"]);
for (const pairing of new Set(fixtures.map(f => f.home.toLowerCase() + "-v-" + f.away.toLowerCase()))) urls.push(["/matchup/" + pairing, "daily", "0.7"]);
for (const [slug, p] of Object.entries(players)) if (p.m > 0) urls.push(["/players/" + slug, "weekly", "0.6"]);
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map(([u, f, pr]) => "  <url><loc>" + SITE + u + "</loc><lastmod>" + lastmod + "</lastmod><changefreq>" + f + "</changefreq><priority>" + pr + "</priority></url>").join("\n") + "\n</urlset>\n";
fs.writeFileSync("public/sitemap.xml", xml);
console.log("✅ routes.json: " + Object.keys(players).length + " players, " + Object.keys(teams).length + " teams, " + fixtures.length + " fixtures \u00b7 sitemap.xml: " + urls.length + " URLs");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
