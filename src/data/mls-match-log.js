// Public source used by MLS's player Match Log. The API may return older seasons
// despite a season selector; verify each row and match against the regular-season scoreboard.
const { MLS_REGULAR_SEASON } = require("./current-scoring");
const { dateInSeason, seasonLocalDay } = require("./feed-season");
const API = "https://stats-api.mlssoccer.com/statistics/players/";
const integer = n => Number.isInteger(n) && n >= 0 ? n : null;
const dayTime = value => Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const score = v => (typeof v === "string" && /^\d+$/.test(v)) ? Number(v) : integer(v);
const idFormat = /^MLS-OBJ-[A-Z0-9]+$/;

function espnFixtureIndex(events, eligible, norm) {
  const index = new Map();
  for (const e of events) {
    if (!eligible.has(String(e.id))) continue;
    const c = e.competitions?.[0]?.competitors;
    const h = c?.find(x => x.homeAway === "home"), a = c?.find(x => x.homeAway === "away");
    const home = norm(h?.team?.abbreviation), away = norm(a?.team?.abbreviation);
    const at = dayTime(e.date), hs = score(h?.score), as = score(a?.score);
    if (!home || !away || home === away || at === null || hs === null || as === null) continue;
    const row = {eventId:String(e.id),date:e.date,home,away,hs,as};
    for (const club of [home,away]) {
      for (const key of [`${at}|${club}`,`${seasonLocalDay(e.date)}|${club}`])
        index.set(key, index.has(key) ? null : row);
    }
  }
  return index;
}

function parseMlsMatch(row, id, season, clubIds, fixtures) {
  const p = row?.player_statistics, scope = season.providers.opta;
  if (row?.season_id !== scope.seasonId || row.season !== scope.year ||
      row.competition_id !== MLS_REGULAR_SEASON || row.scope !== "match" ||
      row.match_status !== "finalWhistle" || row.data_status !== "postmatch" ||
      !dateInSeason(row.planned_kick_off, season) || !/^MLS-MAT-[A-Z0-9]+$/.test(row.match_id ?? "") ||
      p?.player_id !== id || p.match_id !== row.match_id) return null;
  const club = clubIds.get(p.team_id);
  const exact = fixtures.get(`${dayTime(row.planned_kick_off)}|${club}`);
  const match = club ? exact ?? fixtures.get(`${seasonLocalDay(row.planned_kick_off)}|${club}`) : null;
  if (!match || row.result !== `${match.hs}:${match.as}`) return null;
  const ha = club === match.home ? "H" : "A";
  const mins = integer(p.normalized_player_minutes), g = integer(p.goals);
  const teamGoals = ha === "H" ? match.hs : match.as;
  // The MLS endpoint also returns unused substitutes. A recorded substitution
  // can be a real appearance even if the normalized duration rounds to zero.
  if (mins === null || mins > 130 || (mins === 0 && !(p.substitutions_in > 0)) ||
      (g !== null && g > teamGoals)) return null;
  const yellowRed = integer(p.cards_yellow_red), red = integer(p.cards_red);
  return { eventId:match.eventId, matchId:row.match_id, date:match.date, club, opp:ha==="H"?match.away:match.home,
    ha, mins, source:"MLS", g, a:integer(p.assists), sh:integer(p.shots_at_goal_sum), sot:integer(p.shots_on_target),
    fl:integer(p.fouls_sum), yc:integer(p.cards_yellow), rc:yellowRed === null || red === null ? null : yellowRed+red,
    hs:match.hs, as:match.as };
}

async function fetchPlayerMatchLog(get, id, season, clubIds, fixtures) {
  if (!idFormat.test(id)) return [];
  let cursor;
  const cursors = new Set(), seen = new Map();
  for (let page=0;page<3;page++) {
    const query = new URLSearchParams({competition_id:MLS_REGULAR_SEASON,season_id:season.providers.opta.seasonId,per_page:"50"});
    if (cursor) query.set("page_token",cursor);
    const data = await get(API + id + "/matches?" + query, {Origin:"https://www.mlssoccer.com",Accept:"application/json"});
    if (!Array.isArray(data?.match_log)) throw new Error("Unexpected MLS match log");
    for (const row of data.match_log) {
      const match = parseMlsMatch(row,id,season,clubIds,fixtures);
      if (!match) continue;
      if (seen.has(match.eventId) && JSON.stringify(seen.get(match.eventId)) !== JSON.stringify(match))
        throw new Error("Conflicting MLS player match rows");
      seen.set(match.eventId,match);
    }
    cursor = data.next_page_token;
    if (!cursor || data.match_log.some(r=>typeof r.planned_kick_off==="string"&&r.planned_kick_off.slice(0,10)<season.start)) break;
    if (cursors.has(cursor)) throw new Error("Repeated MLS match log cursor");
    cursors.add(cursor);
  }
  return [...seen.values()];
}

function mergedMatchLog(official, espn) {
  const index = new Map();
  for (const row of espn || []) index.set(row.eventId ?? row.date, {...row,mins:null,source:"ESPN"});
  for (const row of official || []) index.set(row.eventId,row);
  return [...index.values()].sort((a,b)=>String(a.date).localeCompare(String(b.date)));
}

async function collectMlsMatchLogs(get, ids, season, clubs, fixtures, options={}) {
  const output = new Map();
  let next=0, finished=0;
  await Promise.all(Array.from({length:options.workers ?? 6},async ()=>{
    while(next<ids.length && Date.now()<(options.deadline??Infinity)){
      const id=ids[next++];
      try { output.set(id,await fetchPlayerMatchLog(get,id,season,clubs,fixtures)); }
      catch { /* missing on this run; never fill in guessed minutes or delete ESPN logs */ }
      if (++finished%50===0) options.progress?.(finished,ids.length);
    }
  }));
  return output;
}

module.exports = { espnFixtureIndex, parseMlsMatch, fetchPlayerMatchLog, mergedMatchLog, collectMlsMatchLogs };
