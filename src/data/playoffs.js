// Postseason scores are a separate dataset, not inputs to season stats or form.
const { dateInSeason } = require("./feed-season.js");

const PLAYOFF_FORMATS = {
  2026: {
    label: "2026 MLS Cup Playoffs",
    summary: "Nine clubs per conference qualify. Seeds 8 and 9 play a Wild Card match. Round One is best of three; the remaining rounds are single elimination.",
    url: "https://www.mlssoccer.com/news/audi-2026-mls-cup-playoffs-format-how-it-works",
  },
  "2027-sprint": {
    label: "2027 Sprint Season",
    summary: "Eight clubs per conference qualify. Every round is single elimination. The higher club in the final Supporters’ Shield standings hosts, including in MLS Cup.",
    url: "https://www.mlssoccer.com/2027mlssprintseason/faq",
  },
  "2027-28": {
    label: "2027–28 MLS Playoffs",
    summary: "Five Division Series winners qualify, plus the top 11 remaining clubs in the league-wide table. The overall table sets the seeds. The first round and quarterfinals are two-leg aggregate series; the semifinals and MLS Cup are single games hosted by the higher seed.",
    url: "https://www.mlssoccer.com/news/mls-announces-new-competition-format-for-the-2027-28-mls-season",
  },
};
const ROUNDS = { "wild-card":"Wild Card", "round-one":"Round One · Best of Three", semifinals:"Conference Semifinals", finals:"Conference Finals", cup:"MLS Cup" };

// Until the old cache is refreshed, it contains untagged 2026 playoff matches.
// Official Decision Day was November 7 ET; the first playoff was November 19 ET.
function leagueMatches(matches, season) {
  return (matches || []).filter(m => m.phase === "regular" || (m.phase == null &&
    (season !== 2026 || Date.parse(m.date) < Date.parse("2026-11-19T05:00:00Z"))));
}
function playoffRound(event, season) {
  if (season.id !== 2026 || event?.season?.year !== 2026 || !dateInSeason(event.date, season)) return null;
  const slug = event.season.slug || "";
  if (slug === "mls-cup" || slug === "mls-cup---final") return { round:"cup", conference:null };
  const match = /^(eastern|western)-conference-playoffs---(wild-card|round-one|semifinals|finals?)$/.exec(slug);
  return match ? { conference:match[1], round:match[2] === "final" ? "finals" : match[2] } : null;
}
const readScore = s => (typeof s === "number" || (typeof s === "string" && /^\d+$/.test(s))) &&
  Number.isInteger(Number(s)) && Number(s) >= 0 ? Number(s) : null;

function verifiedPlayoffs(payloads, season, limit, teamInfo, previous) {
  const clubById = new Map(Object.entries(teamInfo).map(([abbr, team]) => [String(team.id), abbr]));
  if (clubById.size !== 30 || clubById.has("undefined") || clubById.has("null")) throw new Error("Missing MLS club identities");
  const games = new Map();
  for (const board of payloads) {
    if (!Array.isArray(board?.events) || board.events.length >= limit) throw new Error("Incomplete playoff scoreboard");
    for (const event of board.events) {
      const stage = playoffRound(event, season);
      if (!stage) continue;
      const c = event.competitions?.[0], status = c?.status?.type;
      const home = c?.competitors?.find(t => t.homeAway === "home");
      const away = c?.competitors?.find(t => t.homeAway === "away");
      const h = clubById.get(String(home?.team?.id)), a = clubById.get(String(away?.team?.id));
      if (!h || !a || h === a || !event.id || !status?.name || c.competitors.length !== 2) throw new Error("Unverified playoff fixture " + event.id);
      const completed = status.completed === true && status.state === "post" && /^STATUS_(?:FULL_TIME|FINAL(?:_AET|_PEN)?|END_OF_EXTRATIME)$/.test(status.name);
      const inProgress = status.state === "in";
      const hs = completed || inProgress ? readScore(home.score) : null, as = completed || inProgress ? readScore(away.score) : null;
      const hp = completed ? readScore(home.shootoutScore) : null, ap = completed ? readScore(away.shootoutScore) : null;
      const winner = completed && (home.winner === true) !== (away.winner === true) ? (home.winner === true ? h : a) : null;
      if (completed && (!winner || hs == null || as == null ||
          (hs === as && (hp == null || ap == null || hp === ap || (hp > ap ? h : a) !== winner)) ||
          (hs !== as && ((hs > as ? h : a) !== winner || hp != null || ap != null)))) throw new Error("Unverified playoff result " + event.id);
      const game = { id:String(event.id), date:event.date, ...stage, home:h, away:a, completed, inProgress, status:status.description || status.name, homeScore:hs, awayScore:as, homePens:hp, awayPens:ap, winner };
      const existing = games.get(game.id);
      if (existing && JSON.stringify(existing) !== JSON.stringify(game)) throw new Error("Conflicting playoff fixture " + game.id);
      games.set(game.id, game);
    }
  }
  if (previous?.season === season.id && previous.games?.some(old => {
    const latest = games.get(old.id);
    return old.completed && (!latest?.completed || old.home !== latest.home || old.away !== latest.away || old.round !== latest.round);
  })) throw new Error("Playoff feed lost a previously verified result");
  return { season:season.id, games:[...games.values()].sort((a,b) => Date.parse(a.date)-Date.parse(b.date) || a.id.localeCompare(b.id)) };
}

function roundOneSeries(games) {
  const series = new Map();
  for (const game of games) {
    const pair = [game.home, game.away].sort();
    const key = pair.join("-");
    if (!series.has(key)) series.set(key, { key, games:[], wins:Object.fromEntries(pair.map(team => [team, 0])), winner:null });
    const s = series.get(key);
    s.games.push(game);
    if (game.completed && pair.includes(game.winner) && ++s.wins[game.winner] === 2) s.winner = game.winner;
  }
  return [...series.values()].map(s => ({ ...s, games:s.games.filter(g => !s.winner || g.completed) }));
}
module.exports = { PLAYOFF_FORMATS, ROUNDS, leagueMatches, playoffRound, verifiedPlayoffs, roundOneSeries };
