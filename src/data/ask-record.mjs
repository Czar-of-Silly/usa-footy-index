import playoffs from "./playoffs.js";
import regularSeasonResults from "./regular-season-results.js";
import { MLS_TEAMS } from "./teams.mjs";
import { dateInSeason } from "./feed-season.js";
import { seasonConfig } from "../season/catalog.js";
const { ROUNDS } = playoffs;
const mlsClubs = new Set(MLS_TEAMS.map(team=>team.abbr));
const recentMs = 21 * 86_400_000;
const scores = value => Number.isSafeInteger(value) && value >= 0;
const easternDate = new Intl.DateTimeFormat("en-CA",
  {timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
const easternKickoff = new Intl.DateTimeFormat("en-US",
  {timeZone:"America/New_York",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const monthIndex = m => months.findIndex(v=>v.toLowerCase().startsWith(m.toLowerCase()))+1;
const pad2 = value => String(value).padStart(2,"0");

export function requestedMatchDates(question, now = Date.now()) {
  const days = new Set(), seasonMonths = new Set();
  let invalidExactDate=false;
  const fullDate = (year,month,day) => {
    const date = `${year}-${pad2(month)}-${pad2(day)}`;
    const parsed = new Date(date + "T00:00:00Z");
    if (Number.isFinite(+parsed) && parsed.toISOString().slice(0,10) === date) days.add(date);
    else invalidExactDate=true;
  };
  for (const [,year,month,day] of question.matchAll(/\b(20\d\d)-(\d{2})-(\d{2})\b/g)) fullDate(year,month,day);
  for (const [,month,day,year] of question.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/g)) fullDate(year,month,day);
  for (const [,month,day,year] of question.matchAll(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?\b(?!\d)/gi)) {
    const m=monthIndex(month);
    if (year) fullDate(year,m,day);
    else if (m && +day>=1 && +day<=31) days.add(`${pad2(m)}-${pad2(day)}`);
  }
  for (const [,day,month,year] of question.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(20\d\d))?\b/gi)) {
    const m=monthIndex(month);
    if (year) fullDate(year,m,day);
    else if (m && +day>=1 && +day<=31) days.add(`${pad2(m)}-${pad2(day)}`);
  }
  // ET calendar operations use UTC arithmetic on the ET date, so DST is irrelevant.
  if (Number.isFinite(now)) {
    const today = Date.parse(easternDate.format(new Date(now))+"T00:00:00Z");
    for (const [word,offset] of [["yesterday",-1],["today",0],["tomorrow",1]])
      if (new RegExp("\\b"+word+"\\b","i").test(question)) days.add(new Date(today+offset*86_400_000).toISOString().slice(0,10));
  }
  if (!days.size) {
    for (const [,month,year] of question.matchAll(/\b(?:in|during)\s+(January|February|March|April|May|June|July|August|September|October|November|December)(?:\s+(20\d\d))?\b/gi)) {
      const suffix=pad2(monthIndex(month));
      seasonMonths.add(year?`${year}-${suffix}`:suffix);
    }
  }
  const years = new Set([...question.matchAll(/\b20\d{2}\b/g)].map(row=>row[0]));
  const specified = Boolean(days.size || seasonMonths.size || years.size || invalidExactDate);
  function matches(date) {
    const year=date.slice(0,4), month=date.slice(5,7);
    // An exact date wins over a bare year. A month/day inherits any named year.
    if (days.size) return days.has(date) || days.has(date.slice(5)) && (!years.size || years.has(year));
    if (invalidExactDate) return false;
    if (seasonMonths.size) return seasonMonths.has(date.slice(0,7)) || seasonMonths.has(month) && (!years.size || years.has(year));
    return !years.size || years.has(year);
  }
  return { matches, specified };
}

const matchesTeams = (g, teams) => !teams?.length || teams.includes(g.home) || teams.includes(g.away);
const namedPair = (g, teams) => teams?.length >= 2 && teams.includes(g.home) && teams.includes(g.away);
const packResult = g => ({date:easternDate.format(new Date(g.date)),home:g.home,away:g.away,
  homeGoals:g.homeScore,awayGoals:g.awayScore});

export function regularSeasonMatchContext(payload, season, standings, { teams = [], dates, now = Date.now() } = {}) {
  const valid = regularSeasonResults.verifiedRegularSeasonResults(payload,season,standings);
  const ordered = (valid || []).filter(g => matchesTeams(g,teams) && Date.parse(g.date) <= now &&
    (!dates?.specified || dates.matches(easternDate.format(new Date(g.date))))).reverse();
  return {
    regularSeasonHeadToHead:ordered.filter(g=>namedPair(g,teams)).slice(0,8).map(packResult),
    recentRegularSeasonResults:ordered.filter(g=>!namedPair(g,teams)).slice(0,12).map(packResult),
  };
}

function playoffGames(payload, season, clubs = mlsClubs) {
  const config=seasonConfig(season);
  if (payload?.season !== season || !config?.start || !Array.isArray(payload.games)) return [];
  const byId=new Map();
  for (const g of payload.games) {
    if (typeof g?.id !== "string" || !g.id || !Object.hasOwn(ROUNDS,g.round) ||
        g.home===g.away || !clubs.has(g.home) || !clubs.has(g.away) || !dateInSeason(g.date,config)) continue;
    if (!byId.has(g.id)) byId.set(g.id,g);
    else if (JSON.stringify(byId.get(g.id))!==JSON.stringify(g)) byId.set(g.id,null);
  }
  return [...byId.values()].filter(Boolean);
}

export function playoffFinals(payload, season, now = Date.now(), { teams = [], dates, clubs } = {}) {
  return playoffGames(payload,season,clubs).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).flatMap(g=>{
    const date = Date.parse(g.date), et = easternDate.format(new Date(date));
    if (!matchesTeams(g,teams) || dates && !dates.matches(et) ||
        g.completed !== true || (!dates?.specified && !teams.length && date < now - recentMs) || date > now ||
        !scores(g.homeScore) || !scores(g.awayScore)) return [];
    const tied = g.homeScore === g.awayScore;
    if (tied && (!scores(g.homePens) || !scores(g.awayPens) || g.homePens === g.awayPens)) return [];
    const winner = (tied ? g.homePens > g.awayPens : g.homeScore > g.awayScore) ? g.home : g.away;
    if (winner !== g.winner) return [];
    return [{...packResult(g),round:ROUNDS[g.round],winner,
      ...(tied ? {homeShootout:g.homePens,awayShootout:g.awayPens} : {})}];
  }).slice(0,12);
}

export function upcomingPlayoffFixtures(payload, season, now = Date.now(), { teams = [], dates, clubs } = {}) {
  return playoffGames(payload,season,clubs).filter(g => {
    const at=Date.parse(g.date);
    return at >= now && g.completed === false && g.inProgress !== true && /^(scheduled|status_scheduled|not started)$/i.test(g.status || "") &&
      !g.winner && g.homeScore == null && g.awayScore == null &&
      matchesTeams(g,teams) && (!dates || dates.matches(easternDate.format(new Date(at))));
  }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,8).map(g=>{
    const at=new Date(g.date);
    return {date:easternDate.format(at),kickoffET:easternKickoff.format(at),round:ROUNDS[g.round],
      home:g.home,away:g.away,status:"Scheduled"};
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
