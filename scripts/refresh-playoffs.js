// Refresh only the standalone MLS Cup playoff scores dataset.
const fs = require("node:fs");
const path = require("node:path");
const { createGet } = require("../src/data/http.js");
const { CURRENT_SEASON, seasonConfig } = require("../src/season/catalog.js");
const { dateInSeason } = require("../src/data/feed-season.js");
const { playoffRound, verifiedPlayoffs } = require("../src/data/playoffs.js");

const SEASON_ID = 2026;
const SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/soccer/usa.1";
const SCORE_LIMIT = 1000;
const DATA_PATH = path.resolve(__dirname, "../public/data/playoffs-2026.json");
// MLS Cup is Dec. 18 ET. Allow the following morning for the final score to settle.
// https://www.mlssoccer.com/news/major-league-soccer-announces-audi-2026-mls-cup-playoffs-schedule
const PLAYOFF_DATES = { start: "2026-11-19", end: "2026-12-18" };
const POLLING_DATES = { ...PLAYOFF_DATES, end: "2026-12-19" };
// ESPN lists these bracket slots alongside the clubs before the MLS Cup teams qualify.
const CUP_PLACEHOLDERS = {
  home: { id: "131556", abbr: "TBD Home" },
  away: { id: "131554", abbr: "TBD Away" },
};
const CUP_EVENT_ID = "401938809";
const isPlaceholder = (team, slot) => String(team?.id) === slot.id && team?.abbreviation === slot.abbr;
const FINAL_FIELDS = ["home", "away", "round", "conference", "homeScore", "awayScore", "homePens", "awayPens", "winner"];

function isPollingWindow(time, current = CURRENT_SEASON) {
  return current === SEASON_ID && dateInSeason(time, POLLING_DATES);
}

function verifiedClubMap(payload, clubs) {
  const expected = new Set(clubs.map(t => t.abbr));
  const source = payload?.sports?.find(s => s.slug === "soccer")?.leagues?.find(l => l.slug === "usa.1");
  if (expected.size !== 30 || !Array.isArray(source?.teams))
    throw new Error("Missing MLS club identities");
  const byAbbr = Object.create(null), usedIds = new Set();
  for (const { team } of source.teams) {
    const id = String(team?.id ?? ""), abbr = team?.abbreviation;
    if (Object.values(CUP_PLACEHOLDERS).some(slot => slot.id === id || slot.abbr === abbr)) {
      if (usedIds.has(id) || !Object.values(CUP_PLACEHOLDERS).some(slot => isPlaceholder(team, slot)))
        throw new Error("Unverified MLS club identity: " + abbr);
      usedIds.add(id);
      continue;
    }
    if (!expected.has(abbr) || byAbbr[abbr] || !/^\d+$/.test(id) || usedIds.has(id))
      throw new Error("Unverified MLS club identity: " + abbr);
    byAbbr[abbr] = { id };
    usedIds.add(id);
  }
  if (Object.keys(byAbbr).length !== expected.size) throw new Error("Missing MLS club identities");
  return byAbbr;
}

function isUnresolvedCup(event, season, teamInfo, now) {
  if (String(event?.id) !== CUP_EVENT_ID || playoffRound(event, season)?.round !== "cup" ||
      !dateInSeason(event.date, PLAYOFF_DATES) || !(Date.parse(event.date) > Date.parse(now)) ||
      !Array.isArray(event.competitions) || event.competitions.length !== 1) return false;
  const { competitors, status } = event.competitions[0];
  const scheduled = s => s?.name === "STATUS_SCHEDULED" && s.state === "pre" && s.completed === false;
  if (!scheduled(status?.type) || !scheduled(event.status?.type) ||
      !Array.isArray(competitors) || competitors.length !== 2) return false;
  let placeholders = 0;
  for (const [side, slot] of Object.entries(CUP_PLACEHOLDERS)) {
    const c = competitors.find(c => c?.homeAway === side);
    const team = c?.team;
    const id = String(team?.id ?? "");
    if (!id || (c.id != null && String(c.id) !== id) || c.winner === true ||
        (c.score != null && c.score !== "0" && c.score !== 0) || c.shootoutScore != null) return false;
    if (isPlaceholder(team, slot)) {
      placeholders += 1;
    } else if (!Object.hasOwn(teamInfo, team.abbreviation) || String(teamInfo[team.abbreviation]?.id) !== id) {
      return false;
    }
  }
  // Between conference finals ESPN can resolve one side before the other.
  // Withhold only this incomplete match; fully resolved fixtures are verified normally.
  return placeholders > 0;
}

function buildPlayoffRefresh(payload, teamInfo, previous, now = new Date().toISOString()) {
  const season = seasonConfig(SEASON_ID);
  if (previous?.season !== SEASON_ID || !Array.isArray(previous.games) ||
      !previous.games.every(g => /^\d+$/.test(g?.id || "") && dateInSeason(g.date, PLAYOFF_DATES)) ||
      new Set(previous.games.map(g => g.id)).size !== previous.games.length)
    throw new Error("Prior MLS playoff data has an invalid season or fixture");

  // Check capacity before filtering. A truncated season response must never pass.
  if (!Array.isArray(payload?.events) || payload.events.length >= SCORE_LIMIT)
    throw new Error("Incomplete playoff scoreboard");
  const knownIds = new Set(previous.games.map(g => String(g.id)));
  const cupRows = payload.events.filter(e => String(e?.id) === CUP_EVENT_ID).length;
  const events = payload.events.filter(event =>
    cupRows !== 1 || knownIds.has(CUP_EVENT_ID) || !isUnresolvedCup(event, season, teamInfo, now));
  const next = verifiedPlayoffs([{ ...payload, events }], season, SCORE_LIMIT, teamInfo, previous);
  if (!next.games.length) throw new Error("No verified MLS playoff fixtures returned");
  const current = new Map(next.games.map(g => [g.id, g]));
  for (const event of events) {
    if (!playoffRound(event, season)) continue;
    const result = current.get(String(event.id));
    if (!dateInSeason(result.date, PLAYOFF_DATES)) throw new Error("Playoff fixture outside the announced window: " + event.id);
    const providerStatus = event.competitions[0].status.type;
    if ((providerStatus.completed === true && !result.completed) ||
        ((result.completed || result.inProgress) && Date.parse(result.date) > Date.parse(now)))
      throw new Error("Unverified current status for playoff fixture " + event.id);
  }
  for (const old of previous.games) {
    const latest = current.get(old.id);
    if (old.completed && FINAL_FIELDS.some(key => old[key] !== latest?.[key]))
      throw new Error("Previously verified playoff score changed: " + old.id);
    if (old.inProgress && !latest?.completed && !latest?.inProgress)
      throw new Error("Previously in-progress playoff fixture regressed: " + old.id);
    // A missing scheduled fixture is not evidence of cancellation.
    if (!latest) current.set(old.id, old);
  }
  return { ...next, games: [...current.values()].sort((a,b) => Date.parse(a.date)-Date.parse(b.date) || a.id.localeCompare(b.id)) };
}

async function main(args = process.argv.slice(2)) {
  if (args.some(x => x !== "--check" && x !== "--dry-run")) throw new Error("Usage: node scripts/refresh-playoffs.js [--check]");
  const now = new Date().toISOString();
  if (!isPollingWindow(now)) {
    console.log("Outside the verified 2026 MLS playoff refresh window; nothing changed.");
    return;
  }
  const previous = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  const { MLS_TEAMS } = await import("../src/data/teams.mjs");
  const get = createGet({ labelOf: () => "ESPN playoffs" });
  const { scoreDates } = seasonConfig(SEASON_ID).providers.espn;
  const [scoreboard, teams] = await Promise.all([
    get(SCOREBOARD + "/scoreboard?dates=" + encodeURIComponent(scoreDates) + "&limit=" + SCORE_LIMIT),
    get(SCOREBOARD + "/teams"),
  ]);
  const next = buildPlayoffRefresh(scoreboard, verifiedClubMap(teams, MLS_TEAMS), previous, new Date().toISOString());
  const changed = JSON.stringify(previous) !== JSON.stringify(next);
  console.log("Verified " + next.games.filter(g => g.completed).length + " final scores across " + next.games.length + " MLS playoff fixtures.");
  if (!changed || args.length) {
    console.log(changed ? "Dry run: verified changes available; no files written." : "No playoff data changes.");
    return;
  }
  const temp = DATA_PATH + ".tmp-" + process.pid;
  try {
    fs.writeFileSync(temp, JSON.stringify(next) + "\n", { flag: "wx" });
    fs.renameSync(temp, DATA_PATH);
  } finally { fs.rmSync(temp, { force: true }); }
  console.log("Updated playoff scores only.");
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { isPollingWindow, verifiedClubMap, buildPlayoffRefresh };
