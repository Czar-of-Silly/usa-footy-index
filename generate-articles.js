#!/usr/bin/env node
/**
 * USA Footy Index — Front-page article generator
 *
 * Reads public/data/mls-cache.json, builds FACT PACKETS from real data only,
 * asks Claude for 2-4 editorial quick hits, validates every name and number
 * against the facts, and writes public/data/articles.json in the exact shape
 * the front page already renders: {kicker, headline, dek, body, created, status}.
 *
 * Article lanes (each activates only when its data exists):
 *   1. Match recaps      — completed matches from the last 6 days
 *   2. Roster moves      — players whose team changed since the last run
 *                          (snapshot diff via public/data/articles-state.json)
 *   3. Stat races        — assists, tackles, xG over/under-performers
 *   The Golden Boot brief is computed directly from the scoring table, not drafted by Claude.
 *   4. Table stories     — conference leaders, best attack/defense, form
 *
 * Guardrails:
 *   - The prompt forbids inventing scorers, injuries, quotes, or transfers.
 *   - Post-generation, every person-like name in an article must appear in
 *     the fact packet, or the article is demoted to status:"pending"
 *     (the front page only renders "approved").
 *   - Em dashes stripped, AI-tell phrases blocked, length bounds enforced.
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-...  node generate-articles.js
 *   TEST_MODE=1               node generate-articles.js   (no API call; canned output)
 *   node generate-articles.js --golden-boot-only           (refresh only the scored brief)
 *
 * Exits 0 when the key is missing so the data workflow never fails on it.
 */

const fs = require("fs");
const { CURRENT_SEASON, seasonConfig, auxiliarySeasonMatches } = require("./src/season/catalog.js");
const { goldenBootBrief, isGoalRace } = require("./src/editorial/golden-boot.js");
const { seasonLocalDay } = require("./src/data/feed-season.js");

const CACHE = "public/data/mls-cache.json";
const OUT = "public/data/articles.json";
const STATE = "public/data/articles-state.json";
const GEN_STATUS = "public/data/article-gen-status.json";
function writeStatus(reason, extra) {
  try { fs.writeFileSync(GEN_STATUS, JSON.stringify({ reason, checkedAt: new Date().toISOString(), ...extra })); }
  catch (e) { console.log("(could not write " + GEN_STATUS + ": " + e.message + ")"); }
}
const MODEL = "claude-sonnet-4-6";
const MAX_ARTICLES_KEPT = 12;

// Anti-speculation + search-grounding rules appended to every prompt.
const GROUNDING_RULES = [
  "",
  "TRANSFER AND ROSTER-MOVE RULES (these override everything above):",
  "- The roster-moves facts come from roster snapshots only. They do NOT include destination clubs, incoming signings' origin clubs, or transfer fees.",
  "- Before writing about any departure, use web search to find the player's destination club. If search confirms it, state it. If you cannot confirm it, report the departure WITHOUT any destination and NEVER write phrases like 'destination unknown' or 'his destination is unknown'.",
  "- Before writing about any incoming signing, use web search to verify the player's full name spelling and previous club against official club announcements. If you cannot verify a name, leave that player out of the article entirely.",
  "- Never invent, guess, or approximate a player name, club, or fee. A shorter, verified article always beats a longer, speculative one.",
  "- Do not pad with empty observations (e.g. noting that news arrived on the same day as something else unless the timing itself is the story).",
  "- Do not narrate your search process (no \"I need to search for...\", \"Let me verify...\", or similar). Search silently. Your final visible output must be ONLY the JSON array — nothing before it, nothing after it."
].join("\n");


const API_KEY = process.env.ANTHROPIC_API_KEY;
const TEST_MODE = process.env.TEST_MODE === "1";

if (!fs.existsSync(CACHE)) { console.log("❌ " + CACHE + " not found. Run from repo root after a fetch."); writeStatus("no-cache"); process.exit(1); }
const cache = JSON.parse(fs.readFileSync(CACHE, "utf8"));
const season = seasonConfig(cache.season ?? CURRENT_SEASON);
if (!season) throw Error("Articles require a recognized season key");

// Keep exactly one current, verified scoring brief even if editorial generation is skipped.
function readArticles() {
  try {
    const articles = JSON.parse(fs.readFileSync(OUT, "utf8"));
    return Array.isArray(articles) ? articles : [];
  } catch { return []; }
}
const previousArticles = readArticles();
const inSeason = previousArticles.filter(a => auxiliarySeasonMatches(a, season.id));
const previousGoalRace = inSeason.find(a => a.key === "golden-boot");
const scoredBrief = goldenBootBrief(cache, previousGoalRace, new Date().toISOString());
const goalRace = scoredBrief ? { ...scoredBrief, season: season.id } : null;
const otherArticles = inSeason.filter(a => !isGoalRace(a));
const current = [...(goalRace ? [goalRace] : []), ...otherArticles].slice(0, MAX_ARTICLES_KEPT);
if (JSON.stringify(current) !== JSON.stringify(previousArticles)) {
  fs.writeFileSync(OUT, JSON.stringify(current, null, 1));
}
if (process.argv.includes("--golden-boot-only")) process.exit(0);
if (!API_KEY && !TEST_MODE) { console.log("ℹ️  ANTHROPIC_API_KEY not set — skipping editorial drafts."); writeStatus("no-key"); process.exit(0); }
const players = cache.players || [];
const standings = cache.standings || [];
const matches = cache.matches || [];
const teamName = {}; standings.forEach(s => teamName[s.team] = s.name);
const tn = a => teamName[a] || a;

// ─── FACT PACKETS ────────────────────────────────────────────────────────────
const facts = { recaps: [], moves: [], departures: [], arrivals: [], races: {}, table: {} };
const factNames = new Set(); // every legit name the model may use

// 1. Recent completed matches (last 6 days)
const cutoff = Date.now() - 6 * 864e5;
for (const m of matches) {
  if (!m.completed) continue;
  const d = new Date(m.date).getTime();
  if (isNaN(d) || d < cutoff) continue;
  facts.recaps.push({ home: tn(m.home), away: tn(m.away), score: `${m.homeScore}-${m.awayScore}`, date: seasonLocalDay(m.date) });
}

// 2. Roster moves, departures, and arrivals via snapshot diff (v2)
// Departures/arrivals need TWO consecutive runs before announcement, so a
// one-run feed blip never becomes transfer news. v1 snapshots (plain team
// strings, no minutes) migrate automatically.
let state = {};
if (fs.existsSync(STATE)) { try { state = JSON.parse(fs.readFileSync(STATE, "utf8")); } catch {} }
if (!auxiliarySeasonMatches(state, season.id)) state = {};
const prevSnap = {};
for (const [n, v] of Object.entries(state.playerTeams || {})) prevSnap[n] = typeof v === "string" ? { t: v, m: 0 } : v;
const pendingOut = state.pendingOut || {};
const pendingIn = state.pendingIn || {};
const announced = state.announced || [];
const nowSnap = {};
for (const p of players) if (p.n && p.t && !p.departed) nowSnap[p.n] = { t: p.t, m: p.m || 0 };
if (Object.keys(prevSnap).length) {
  for (const [n, v] of Object.entries(nowSnap)) {
    if (prevSnap[n] && prevSnap[n].t !== v.t) facts.moves.push({ player: n, from: tn(prevSnap[n].t), to: tn(v.t) });
  }
  // (diff-based departure detection removed: departures now come from the
  // cache's departed flag -- see below, outside this gate)
  const inCandidates = { ...pendingIn };
  for (const [n, v] of Object.entries(nowSnap)) if (!prevSnap[n] && !inCandidates[n]) inCandidates[n] = { t: v.t, runs: 0 };
  for (const [n, rec] of Object.entries(inCandidates)) {
    if (!nowSnap[n] || announced.includes(n)) { delete pendingIn[n]; continue; }
    rec.runs += 1;
    if (rec.runs >= 2 && facts.arrivals.length < 3) {
      facts.arrivals.push({ player: n, joined: tn(nowSnap[n].t) });
      announced.push(n); delete pendingIn[n];
    } else pendingIn[n] = rec;
  }
}
// departures: read the cache's departed flag (fetch-data retains vanished
// players and confirms over two runs) -- one source of truth, no baseline needed
for (const p of players) {
  if (!p.departed || (p.m || 0) < 450 || announced.includes(p.n)) continue;
  if (facts.departures.length >= 3) break;
  facts.departures.push({ player: p.n, lastClub: tn(p.t), minutesThisSeason: p.m || 0 });
  announced.push(p.n);
}
const newState = { season: season.id, playerTeams: nowSnap, pendingOut, pendingIn, announced: announced.slice(-60), updated: new Date().toISOString() };

// 3. Stat races (raw cache stats only — grades are client-side)
const withMins = players.filter(p => (p.m || 0) >= 450);
const top = (key, n = 3, min = 1) => withMins
  .filter(p => (p[key] || 0) >= min)
  .sort((a, b) => (b[key] || 0) - (a[key] || 0)).slice(0, n)
  .map(p => ({ player: p.n, team: tn(p.t), value: p[key] }));
facts.races.assists = top("as", 3);
facts.races.tackles = top("tk", 3);
const xgOver = withMins.filter(p => (p.g || 0) >= 4 && (p.xg || 0) > 0)
  .map(p => ({ player: p.n, team: tn(p.t), goals: p.g, xg: +(+p.xg).toFixed(1), diff: +((p.g || 0) - (p.xg || 0)).toFixed(1) }))
  .sort((a, b) => b.diff - a.diff);
facts.races.xgOverperformers = xgOver.slice(0, 2);
facts.races.xgUnderperformers = xgOver.slice(-2).reverse();

// 4. Table stories
for (const conf of (season.table === "single-table" ? ["MLS"] : ["Eastern", "Western"])) {
  const rows = standings.filter(s => conf === "MLS" || s.conf === conf).sort((a, b) => b.pts - a.pts);
  if (rows.length) {
    const L = rows[0];
    facts.table[conf] = { leader: L.name, pts: L.pts, record: `${L.w}W-${L.d}D-${L.l}L`, gf: L.gf, ga: L.ga };
  }
}
const byGf = [...standings].sort((a, b) => b.gf - a.gf)[0];
const byGa = [...standings].sort((a, b) => a.ga - b.ga)[0];
if (byGf) facts.table.bestAttack = { team: byGf.name, gf: byGf.gf };
if (byGa) facts.table.bestDefense = { team: byGa.name, ga: byGa.ga };

// register every legit name (players + teams) for validation
// Skip generation when nothing material changed since the last run
newState.factsHash = require("crypto").createHash("md5").update(JSON.stringify([facts.recaps, facts.moves, facts.departures, facts.arrivals, facts.races, facts.table])).digest("hex");
fs.writeFileSync(STATE, JSON.stringify(newState));
console.log("Lanes — recaps:" + facts.recaps.length + " moves:" + facts.moves.length + " departures:" + facts.departures.length + " arrivals:" + facts.arrivals.length);
if (state.factsHash && state.factsHash === newState.factsHash && !TEST_MODE) {
  console.log("ℹ️  Facts unchanged since last run — no new briefs needed.");
  writeStatus("unchanged", { recaps: facts.recaps.length, moves: facts.moves.length, departures: facts.departures.length, arrivals: facts.arrivals.length });
  process.exit(0);
}
for (const p of players) if (p.n) factNames.add(p.n);
for (const d of facts.departures) factNames.add(d.player);
for (const s of standings) { factNames.add(s.name); factNames.add(s.team); }

// ─── PROMPT ──────────────────────────────────────────────────────────────────
const prompt = `You write short front-page briefs for USA Footy Index, an MLS analytics broadsheet. Voice: confident newspaper desk, plain declarative sentences, numbers doing the talking. Never promotional, never breathless.

STRICT RULES:
- Use ONLY the facts below. Do not invent scorers, injuries, quotes, transfers, streaks, or any detail not present.
- Never use em dashes or the words "delve", "testament", "landscape", "showcase", "underscore".
- No emoji. No exclamation marks.
- Do not cover the Golden Boot, scoring race, scoring charts, or who leads in total goals. The site generates that brief separately.
- Match recap dates in the facts are Eastern Time calendar dates. Use them as supplied.
- If the facts include matches, lead with a recap. If they include roster moves, departures, or arrivals, one brief covers the movement news. Otherwise write stat-race and table briefs.
- Departures mean a player is no longer in the MLS record. The packet does not know where he went: use web search to confirm the destination. If confirmed, name it. If not confirmed, report only the departure and season line and say nothing at all about the destination: the phrase "destination unknown" and every variant of it is banned.

FACTS (JSON):
${JSON.stringify(facts, null, 1)}

Return ONLY a JSON array (no markdown fences, no preamble) of 2 to 4 briefs:
[{"kicker":"2-4 word section label like 'Golden Boot · Race'","headline":"max 60 chars, punchy","dek":"one italic-style standfirst sentence, max 140 chars","body":"55-90 words of plain prose"}]`;

// ─── CLAUDE CALL ─────────────────────────────────────────────────────────────
let lastStopReason = null;
async function callClaude() {
  if (TEST_MODE) {
    return JSON.stringify([{ kicker: "Edition · Test", headline: "Test Editorial Brief", dek: "A test standfirst.", body: "Plain test prose follows here to satisfy the length bounds of the validator, with additional words describing the edition in strictly factual terms drawn from the packet above, and nothing invented anywhere in this body." }]);
  }
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }], max_tokens: 4096, messages: [{ role: "user", content: prompt + GROUNDING_RULES }] })
  });
  if (!res.ok) throw new Error("Anthropic API " + res.status + ": " + (await res.text()).slice(0, 200));
  const data = await res.json();
  lastStopReason = data.stop_reason || null;
  return (data.content || []).map(c => c.text || "").join("");
}

// ─── VALIDATION ──────────────────────────────────────────────────────────────
const stripDashes = s => String(s || "").replace(/\s*[—–]\s*/g, ", ").replace(/,\s*,/g, ", ");
const BANNED = /delve|testament|landscape|showcase|underscore|[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]|!/iu;

function validate(a) {
  const problems = [];
  const body = stripDashes(a.body), headline = stripDashes(a.headline), dek = stripDashes(a.dek);
  const words = body.split(/\s+/).filter(Boolean).length;
  if (words < 30 || words > 120) problems.push("body length " + words + "w");
  if (headline.length > 70) problems.push("headline too long");
  if (BANNED.test(headline + " " + dek + " " + body)) problems.push("banned phrase/char");
  if (/destinations?\s+(?:is|are|was|were|remains?|stays?)\s+(?:unknown|unclear|a mystery|undisclosed|not known)/i.test(headline + " " + dek + " " + body)) problems.push("destination-unknown phrasing");
  // every person-like name (Two Capitalized Words) must exist in the fact
  // names; ordinary capitalized phrases are allowlisted so "Golden Boot" or
  // "Eastern Conference" never demote a legit brief
  const ALLOW = new Set(("Golden Boot Race Boot Eastern Western Conference League Cup Shield Supporters MLS USA Footy Index The This That After With Over Under Table Week Matchweek January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday New England City United FC Sporting Real Inter Los Angeles San Jose Salt Lake St Louis").split(" "));
  const nameLike = (headline + " " + body).match(/\b[A-ZÀ-Þ][a-zà-þ'’.-]+ [A-ZÀ-Þ][a-zà-þ'’.-]+\b/g) || [];
  for (const nm of nameLike) {
    const toks = nm.split(" ");
    const tokKnown = raw => { const t = raw.replace(/['’]s\b/, "").replace(/[.,'’]/g, ""); return ALLOW.has(t) || [...factNames].some(f => f.includes(t)); };
    if (!toks.every(tokKnown)) problems.push("unknown name: " + nm);
  }
  return { article: { kicker: stripDashes(a.kicker).slice(0, 40), headline, dek: dek.slice(0, 150), body }, problems };
}

// ─── MAIN ────────────────────────────────────────────────────────────────────
(async () => {
  let raw;
  try { raw = await callClaude(); }
  catch (e) { console.log("❌ " + e.message); writeStatus("api-error", { message: String(e.message || e).slice(0, 300) }); process.exit(1); }

  let arr;
  const cleaned = raw.replace(/```json|```/g, "").trim();
  try { arr = JSON.parse(cleaned); }
  catch {
    // Safety net: if anything slipped through before/after the array (shouldn't happen
    // now that narration is banned and the token budget is raised), pull out just the [...] span.
    const m = cleaned.match(/\[[\s\S]*\]/);
    if (m) { try { arr = JSON.parse(m[0]); } catch {} }
  }
  if (!arr) {
    console.log("❌ Model did not return valid JSON. Stop reason: " + lastStopReason + ". First 200 chars:\n" + raw.slice(0, 200));
    writeStatus("bad-json", { preview: raw.slice(0, 200), stopReason: lastStopReason });
    process.exit(1);
  }
  if (!Array.isArray(arr)) { console.log("❌ Expected a JSON array."); writeStatus("not-array", { stopReason: lastStopReason }); process.exit(1); }

  const now = new Date().toISOString();
  const fresh = [];
  for (const a of arr.slice(0, 4)) {
    if (isGoalRace(a)) continue;
    const { article, problems } = validate(a || {});
    const status = problems.length ? "pending" : "approved";
    fresh.push({ ...article, season: season.id, created: now, status });
    console.log((status === "approved" ? "✅ " : "⏸  pending: ") + article.headline + (problems.length ? "   [" + problems.join("; ") + "]" : ""));
  }

  // Merge with prior drafts, reserving the first slot for the computed scoring brief.
  const seen = new Set(fresh.map(a => a.headline.toLowerCase()));
  const kept = otherArticles.filter(a => a && a.headline && !seen.has(a.headline.toLowerCase()));
  const all = [...(goalRace ? [goalRace] : []), ...fresh, ...kept].slice(0, MAX_ARTICLES_KEPT);

  fs.writeFileSync(OUT, JSON.stringify(all, null, 1));
  const ap = all.filter(a => a.status === "approved").length;
  const pendingReasons = fresh.filter(a => a.status === "pending");
  writeStatus("wrote", { total: all.length, approved: ap, pendingThisRun: pendingReasons.length });
  console.log("\n   " + OUT + " written: " + all.length + " total, " + ap + " approved (front page shows approved only).");
})();
