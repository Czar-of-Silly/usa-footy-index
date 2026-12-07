import playoffs from "../data/playoffs.js";
import { dateInSeason } from "../data/feed-season.js";
import { isUpcomingFixture } from "../data/scheduled-fixtures.mjs";
import { seasonConfig } from "../season/catalog.js";

// The comparison uses the same league-wide Power scores as the table.
// An unrated opponent is part of the schedule, but cannot contribute an estimate.
export function fixtureDifficulty(matches, leaguePower, standings, season, now = Date.now()) {
  const scope = seasonConfig(season);
  if (!scope?.providers) return [];
  const clubs = new Set((standings || []).map(row=>row?.team).filter(Boolean));
  const scores = new Map();
  for (const row of leaguePower || []) {
    if (!clubs.has(row?.abbr) || !Number.isFinite(row.power) || row.power < 0 || row.power > 100) continue;
    scores.set(row.abbr, scores.has(row.abbr) && scores.get(row.abbr)!==row.power ? null : row.power);
  }

  const byId = new Map();
  for (const game of playoffs.leagueMatches((matches || []).filter(Boolean),season)) {
    if (!game.id || !clubs.has(game.home) || !clubs.has(game.away) ||
        game.home === game.away || !dateInSeason(game.date,scope)) continue;
    const id = String(game.id), time = Date.parse(game.date);
    const row = {id,time,home:game.home,away:game.away,upcoming:isUpcomingFixture(game,now)};
    const old = byId.get(id);
    if (!byId.has(id)) byId.set(id,row);
    else if (!old || ["time","home","away","upcoming"].some(key=>old[key]!==row[key])) byId.set(id,null);
  }

  const schedule = new Map();
  function add(team, opponent, venue, game) {
    if (!schedule.has(team)) schedule.set(team,[]);
    schedule.get(team).push({id:game.id, time:game.time, opponent, venue, power:scores.get(opponent) ?? null});
  }
  for (const game of byId.values()) {
    if (!game?.upcoming) continue;
    add(game.home,game.away,"H",game);
    add(game.away,game.home,"A",game);
  }

  const rows = [...schedule.entries()].map(([team,schedule])=>{
    const games=schedule.sort((a,b)=>a.time-b.time||a.id.localeCompare(b.id)).slice(0,5);
    const score=games.some(game=>game.power===null) ? null : games.reduce((sum,game)=>sum+game.power,0)/games.length;
    return {team,games,score};
  }).sort((a,b)=>(b.score ?? -1)-(a.score ?? -1)||a.team.localeCompare(b.team));
  let last = null, rank = 0;
  return rows.map((row,i)=>{
    if (row.score!==null && row.score!==last) rank=i+1;
    last=row.score;
    return {...row,rank:row.score===null?null:rank};
  });
}
