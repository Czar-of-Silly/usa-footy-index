// Long-lived, season-scoped results for head-to-head. Do not use the rolling
// fixture window, playoff scoreboard or player season totals as substitutes.
const { dateInSeason, espnEventInSeason } = require("./feed-season.js");
const { seasonConfig } = require("../season/catalog.js");
const count = v => Number.isSafeInteger(v) && v >= 0;
const score = v => typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v;
const validId = v => typeof v === "string" && /^[1-9]\d*$/.test(v);

function verifiedRegularSeasonResults(data, season, standings) {
  if (data?.season !== season || data?.competition !== "regular-season" ||
      !Array.isArray(data.results) || !data.results.length) return null;
  const config = seasonConfig(season);
  if (!config?.providers || !Array.isArray(standings) || !standings.length) return null;
  const fields = ["w", "d", "l", "gf", "ga"];
  const totals = new Map();
  for (const standing of standings) {
    if (typeof standing?.team !== "string" || !standing.team || totals.has(standing.team) ||
        !fields.every(k => count(standing[k])) || standing.w + standing.d + standing.l > config.regularSeasonMatches) return null;
    totals.set(standing.team, { w: 0, d: 0, l: 0, gf: 0, ga: 0 });
  }
  const ids = new Set(), clubTimes = new Set();
  for (const m of data.results) {
    const home = totals.get(m?.home), away = totals.get(m?.away);
    if (!home || !away || home === away || !validId(m.id) || ids.has(m.id) || !dateInSeason(m.date, config) ||
        !count(m.homeScore) || !count(m.awayScore)) return null;
    const kickoff = Date.parse(m.date), homeTime = m.home + "|" + kickoff, awayTime = m.away + "|" + kickoff;
    if (clubTimes.has(homeTime) || clubTimes.has(awayTime)) return null;
    ids.add(m.id);
    clubTimes.add(homeTime);
    clubTimes.add(awayTime);
    home[m.homeScore > m.awayScore ? "w" : m.homeScore < m.awayScore ? "l" : "d"]++;
    away[m.awayScore > m.homeScore ? "w" : m.awayScore < m.homeScore ? "l" : "d"]++;
    home.gf += m.homeScore; home.ga += m.awayScore;
    away.gf += m.awayScore; away.ga += m.homeScore;
  }
  if (!standings.every(s => fields.every(k => s[k] === totals.get(s.team)[k]))) return null;
  return [...data.results].sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.id.localeCompare(b.id));
}

function regularSeasonResultsFromScoreboard(board, completedIds, teams, standings, season) {
  const allowed = new Set(completedIds.map(String));
  const config = seasonConfig(season);
  if (!config?.providers) return null;
  const clubs = new Map(Object.entries(teams).map(([abbr, club]) => [String(club.id), abbr]));
  const byId = new Map();
  for (const event of board.events || []) {
    const id = String(event.id), game = event.competitions?.[0];
    if (!allowed.has(id) || !espnEventInSeason(event, config) || game?.status?.type?.completed !== true ||
        game?.status?.type?.name !== "STATUS_FULL_TIME" || !Array.isArray(game.competitors) || game.competitors.length !== 2) continue;
    const h = game.competitors.find(row => row?.homeAway === "home");
    const a = game.competitors.find(row => row?.homeAway === "away");
    const home = clubs.get(String(h?.team?.id)), away = clubs.get(String(a?.team?.id));
    const homeScore = score(h?.score), awayScore = score(a?.score);
    if (!home || !away || home === away || !count(homeScore) || !count(awayScore)) return null;
    const record = { id, date: event.date, home, away, homeScore, awayScore };
    if (byId.has(id) && JSON.stringify(byId.get(id)) !== JSON.stringify(record)) return null;
    byId.set(id, record);
  }
  if (byId.size !== allowed.size) return null;
  const data = { season, competition: "regular-season", results: [...byId.values()] };
  const results = verifiedRegularSeasonResults(data, season, standings);
  return results ? { ...data, results } : null;
}

function matchupResults(results, home, away) {
  if (!Array.isArray(results)) return null;
  return results.filter(m => (m.home === home && m.away === away) || (m.home === away && m.away === home)).reverse();
}

function matchupClubForm(results, club, publishedForm) {
  const points = { W: 3, D: 1, L: 0 };
  const res = publishedForm?.results ?? (results || []).filter(m => m.home === club || m.away === club)
    .slice(-5).map(m => {
      if (m.homeScore === m.awayScore) return "D";
      return (m.home === club) === (m.homeScore > m.awayScore) ? "W" : "L";
    });
  return { res, pts: res.reduce((sum, result) => sum + points[result], 0), n: res.length };
}

module.exports = { verifiedRegularSeasonResults, regularSeasonResultsFromScoreboard, matchupResults, matchupClubForm };
