import playoffs from "./playoffs.js";
import regularSeasonResults from "./regular-season-results.js";
import { isUpcomingFixture } from "./scheduled-fixtures.mjs";

const validScore = value => Number.isSafeInteger(value) && value >= 0 ||
  typeof value === "string" && /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
const containsClub = (game, club) => !club || game.home === club || game.away === club;
const byDate = (a, b) => Date.parse(a.date) - Date.parse(b.date) || String(a.id).localeCompare(String(b.id));

// The ledger is a verified history of finals, not a schedule. Dedupe against
// the short league fixture window so a stale scheduled row cannot beat its final.
export function homeRegularSeasonFeed({ matches, ledger, standings, season, club, now = Date.now() }) {
  const rolling = playoffs.leagueMatches((Array.isArray(matches) ? matches : []).filter(Boolean), season);
  const verified = regularSeasonResults.verifiedRegularSeasonResults(ledger,season,standings);
  const finalById = new Map();
  for (const game of verified ?? rolling.filter(m => m.completed === true)) {
    if (game.id == null || !game.home || !game.away || game.home === game.away ||
        !Number.isFinite(Date.parse(game.date)) || Date.parse(game.date) > now ||
        !validScore(game.homeScore) || !validScore(game.awayScore)) continue;
    finalById.set(String(game.id),{id:String(game.id),date:game.date,home:game.home,away:game.away,
      homeScore:Number(game.homeScore),awayScore:Number(game.awayScore),completed:true});
  }
  const finals = [...finalById.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)||String(a.id).localeCompare(String(b.id)));
  const pending = rolling.filter(m=>!finalById.has(String(m.id)));
  const planned = pending.filter(m=>isUpcomingFixture(m,now)).sort(byDate);
  const inProgress = pending.filter(m=>m.id!=null&&m.inProgress===true&&!m.completed&&m.home&&m.away&&m.home!==m.away&&
    Number.isFinite(Date.parse(m.date))&&Date.parse(m.date)<=now).sort(byDate);
  const clubFinals = finals.filter(m=>containsClub(m,club));
  const clubPlanned = planned.filter(m=>containsClub(m,club));
  return { latest:finals.slice(0,6), upcoming:planned.slice(0,6),
    clubLatest:clubFinals.slice(0,5), clubNext:clubPlanned[0]??null,
    // Filter by club before applying the bound; a club may be absent from the
    // league-wide slice. Keep only the current club/league comparison window.
    visitMatches:[...clubFinals.slice(0,20),...[...inProgress.filter(m=>containsClub(m,club)),...clubPlanned].slice(0,20)] };
}

// Presentation only: playoff scores never enter regular-season form or ratings.
export function homePlayoffSlate(games, { club, now = Date.now(), limit = 4 } = {}) {
  const valid = (games || []).filter(g => Number.isFinite(Date.parse(g.date)) &&
    (!club || g.home === club || g.away === club));
  const date = g => Date.parse(g.date);
  return {
    upcoming: valid.filter(g => !g.completed && !/postpon|cancel|abandon|suspend/i.test(g.status || "") &&
      (g.inProgress || date(g) >= now)).sort((a, b) => date(a) - date(b)).slice(0, limit),
    latest: valid.filter(g => g.completed && [g.home, g.away].includes(g.winner) &&
      [g.homeScore, g.awayScore].every(s => Number.isInteger(s) && s >= 0))
      .sort((a, b) => date(b) - date(a)).slice(0, limit),
  };
}

export function playoffScoreLine(g) {
  if (g.homeScore == null || g.awayScore == null) return g.home + " vs " + g.away;
  const pens = g.completed && Number.isInteger(g.homePens) && Number.isInteger(g.awayPens)
    ? ` (${g.homePens}–${g.awayPens} pens)` : "";
  return `${g.home} ${g.homeScore}–${g.awayScore} ${g.away}${pens}`;
}
