import playoffs from "./playoffs.js";
const { leagueMatches, ROUNDS } = playoffs;
const recentMs = 21 * 86_400_000;
const scores = value => Number.isSafeInteger(value) && value >= 0;
const leagueScore = value => scores(value) ? value :
  typeof value==="string" && /^\d+$/.test(value) && scores(Number(value)) ? Number(value) : null;
const easternDate = new Intl.DateTimeFormat("en-CA",
  {timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});

export function recentFinals(games, season, now = Date.now()) {
  return leagueMatches(Array.isArray(games)?games.filter(Boolean):[], season)
    .filter(g => g?.completed === true && g.home && g.away && leagueScore(g.homeScore)!=null && leagueScore(g.awayScore)!=null
      && Date.parse(g.date) >= now - recentMs && Date.parse(g.date) <= now)
    .sort((a,b) => Date.parse(b.date)-Date.parse(a.date))
    .map(g => [easternDate.format(new Date(g.date)),g.home,leagueScore(g.homeScore),leagueScore(g.awayScore),g.away]);
}

export function playoffFinals(payload, season, now = Date.now()) {
  if (payload?.season !== season || !Array.isArray(payload.games)) return [];
  const ids = new Set();
  return [...payload.games].sort((a,b)=>Date.parse(b?.date)-Date.parse(a?.date)).flatMap(g=>{
    const date = Date.parse(g?.date);
    if (!g?.id || ids.has(g.id) || !Object.hasOwn(ROUNDS,g.round) || !g.home || !g.away ||
        g.completed !== true || !Number.isFinite(date) || date < now - recentMs || date > now ||
        !scores(g.homeScore) || !scores(g.awayScore)) return [];
    const tied = g.homeScore === g.awayScore;
    if (tied && (!scores(g.homePens) || !scores(g.awayPens) || g.homePens === g.awayPens)) return [];
    const winner = (tied ? g.homePens > g.awayPens : g.homeScore > g.awayScore) ? g.home : g.away;
    if (winner !== g.winner) return [];
    ids.add(g.id);
    return [{date:easternDate.format(new Date(date)),round:ROUNDS[g.round],home:g.home,away:g.away,
      homeGoals:g.homeScore,awayGoals:g.awayScore,winner,
      ...(tied ? {homeShootout:g.homePens,awayShootout:g.awayPens} : {})}];
  });
}
const normalize = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const generic = new Set(["united","city","club","football","fc","sc","cf","new","los","real","sporting"]);
export function mentionedTeams(question, standings) {
  const phrase = " "+normalize(question)+" ";
  const teams = standings.map(s=>({abbr:s.team,name:normalize(s.name),tokens:normalize(s.name).split(" ").filter(t=>t.length>2&&!generic.has(t))}));
  const unique = new Map();
  for (const team of teams) for(const token of new Set(team.tokens)) unique.set(token,(unique.get(token)||0)+1);
  return teams.map(team=>{
    const short = normalize(team.abbr);
    const strength = team.name && phrase.includes(" "+team.name+" ") ? 3
      : short && phrase.includes(" "+short+" ") ? 2
      : team.tokens.some(t=>unique.get(t)===1&&phrase.includes(" "+t+" ")) ? 1 : 0;
    return {abbr:team.abbr,strength};
  }).filter(x=>x.strength).sort((a,b)=>b.strength-a.strength).slice(0,3).map(t=>t.abbr);
}
