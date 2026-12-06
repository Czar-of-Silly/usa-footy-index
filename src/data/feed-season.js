const { CURRENT_SEASON, PUBLISHED_SEASONS, UPCOMING_SEASONS, seasonConfig, divisionFor } = require("../season/catalog.js");
const { MLS_REGULAR_SEASON } = require("./current-scoring.js");
const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const easternDay = new Intl.DateTimeFormat("en-CA", { timeZone:"America/New_York", year:"numeric", month:"2-digit", day:"2-digit" });
const espnScoreDates = p => Array.isArray(p.scoreDates) ? p.scoreDates : [p.scoreDates];

function requireFeedSeason(id = CURRENT_SEASON) {
  const s = seasonConfig(id), p = s?.providers;
  if (!s || !isoDay.test(s.start) || !isoDay.test(s.end) || s.start > s.end ||
      !Number.isInteger(p?.espn?.year) || !p.espn.slug || !Number.isInteger(p.espn.seasonType) ||
      !espnScoreDates(p.espn).length || espnScoreDates(p.espn).some(value => typeof value !== "string" || !value) ||
      !Number.isInteger(p.espn.standingsSeason) || !Number.isInteger(p.espn.standingsType) ||
      (s.id !== 2026 && (!p.espn.standingsLabel || !p.asa?.stageName)) || !Number.isInteger(p?.opta?.year) ||
      !/^MLS-SEA-[A-Z0-9]+$/.test(p?.opta?.seasonId || "") || !p?.asa?.seasonName ||
      !Number.isInteger(s.regularSeasonMatches) || s.regularSeasonMatches <= 0)
    throw new Error("Season " + id + " has no fully verified live feed selectors");
  if (s.id === CURRENT_SEASON && !PUBLISHED_SEASONS.includes(s.id))
    throw new Error("The current season must be explicitly published before refreshing");
  for (const otherKey of new Set([...PUBLISHED_SEASONS, ...UPCOMING_SEASONS])) {
    const other = seasonConfig(otherKey);
    if (!other?.providers || other.id === s.id || !isoDay.test(other.start) || !isoDay.test(other.end)) continue;
    if (s.start <= other.end && other.start <= s.end)
      throw new Error("Live feed window for " + s.id + " overlaps " + other.id);
  }
  return s;
}

function seasonLocalDay(value) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return null;
  return easternDay.format(new Date(value));
}

function dateInSeason(value, s) {
  const day = seasonLocalDay(value);
  return day !== null && day >= s.start && day <= s.end;
}

function isOptaSeasonRow(row, s) {
  return row?.competition_id === MLS_REGULAR_SEASON &&
    row.season_id === s.providers.opta.seasonId && row.season === s.providers.opta.year;
}

function validateOptaCache(cache, s) {
  const meta = cache?.meta;
  const rows = Object.entries(cache?.players || {});
  if (meta?.competition_id !== MLS_REGULAR_SEASON || meta.season_id !== s.providers.opta.seasonId ||
      (meta.season != null && meta.season !== s.providers.opta.year) ||
      (meta.site_season != null && meta.site_season !== s.id) || !rows.length ||
      rows.some(([id, row]) => row?.player_id !== id || !isOptaSeasonRow(row, s)) ||
      Object.entries(cache?.scoringStints || {}).some(([id, stints]) => !Array.isArray(stints) || !stints.length ||
        stints.some(row => row?.player_id !== id || !isOptaSeasonRow(row, s)))) {
    throw new Error("Opta cache does not match configured season " + s.id);
  }
  return cache;
}

function isEspnRegularPhase(event, s) {
  const scope = s.providers.espn;
  return event?.season?.year === scope.year && event.season.slug === scope.slug && Number(event.season.type) === scope.seasonType;
}

function espnEventInSeason(event, s) {
  return isEspnRegularPhase(event, s) && dateInSeason(event.date, s);
}

function espnScheduleEventInSeason(event, s) {
  const es = event?.season, scope = s.providers.espn;
  const allowedPlayoffs = scope.includePostseason === true && es?.year === scope.year &&
    /^(?:(?:eastern|western)-conference-playoffs(?:---.+)?|mls-cup(?:---.+)?)$/.test(es.slug || "");
  return (isEspnRegularPhase(event, s) || allowedPlayoffs) && dateInSeason(event.date, s);
}

// Calendars are provider request selectors, not season identities. Fetch
// verified calendar selector(s) separately, then partition by phase AND bounds.
function espnRegularScoreboard(payloads, s, limit) {
  const events = new Map();
  for (const payload of payloads) {
    if (!Array.isArray(payload?.events) || payload.events.length >= limit)
      throw new Error("Incomplete ESPN season scoreboard response");
    for (const event of payload.events) {
      if (!isEspnRegularPhase(event, s)) continue;
      if (!dateInSeason(event.date, s) || !event.id)
        throw new Error("Out-of-scope ESPN season scoreboard event");
      if (events.has(event.id) && events.get(event.id).date !== event.date)
        throw new Error("Conflicting ESPN fixture dates for season " + s.id);
      events.set(event.id, event);
    }
  }
  if (!events.size) throw new Error("No ESPN fixtures match the verified scope for season " + s.id);
  return { events: [...events.values()] };
}

function espnStandingsGroups(payload, s) {
  const scope = s.providers.espn, year = scope.year;
  if (payload?.season?.year !== year || (scope.standingsLabel && payload.season.displayName !== scope.standingsLabel))
    throw new Error("ESPN standings do not match configured season " + s.id);
  const groups = (s.table === "single-table" && payload.standings)
    ? [{ standings:payload.standings }] : payload.children;
  if (!Array.isArray(groups) || !groups.length || (s.table === "single-table" && groups.length !== 1) ||
      groups.some(c => c.standings?.season !== year || c.standings.seasonType !== scope.standingsType ||
        !Array.isArray(c.standings.entries)))
    throw new Error("ESPN standings do not match configured season " + s.id);
  return groups;
}

function espnStandingScope(s, group, entry, club) {
  if (s.table !== "single-table")
    return { conf:String(group?.abbreviation || "").includes("East") ? "Eastern" : "Western" };
  const rank = entry?.rank ?? entry?.stats?.find(stat => stat.name === "rank")?.value;
  const division = divisionFor(s.id, club);
  return {
    ...(Number.isInteger(rank) && rank > 0 && { leagueRank:rank }),
    ...(division && { division }),
  };
}

module.exports = {
  requireFeedSeason, dateInSeason, seasonLocalDay, isOptaSeasonRow, validateOptaCache, espnEventInSeason,
  espnScheduleEventInSeason, espnScoreDates, espnRegularScoreboard, espnStandingsGroups, espnStandingScope,
};
