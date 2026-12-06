// A soccer season is not a calendar year. Only a deliberate catalog change can
// publish a new season; the January date rollover must not switch provider scopes.
const CURRENT_SEASON = 2026;
const PUBLISHED_SEASONS = Object.freeze([2026, 2025, 2024]);
const UPCOMING_SEASONS = Object.freeze(["2027-sprint", "2027-28", "2028-29"]);

const FORMAT_URL = "https://www.mlssoccer.com/news/mls-announces-new-competition-format-for-the-2027-28-mls-season";
const SPRINT_URL = "https://www.mlssoccer.com/news/major-league-soccer-announces-2027-sprint-season-schedule";
const DIVISIONS_2027_28 = Object.freeze({
  Northeast: Object.freeze(["MTL", "NE", "NYC", "PHI", "RBNY", "TOR"]),
  Southeast: Object.freeze(["ATL", "CLT", "DC", "MIA", "NSH", "ORL"]),
  Central: Object.freeze(["CHI", "CIN", "CLB", "SKC", "MIN", "STL"]),
  Southwest: Object.freeze(["ATX", "DAL", "HOU", "LAFC", "LA", "SD"]),
  Northwest: Object.freeze(["COL", "POR", "RSL", "SEA", "SJ", "VAN"]),
});

const archive = id => Object.freeze({
  id, label: String(id), kind: "standard", table: "conferences", regularSeasonMatches: 34,
  start: null, end: null, window: String(id), divisions: null, sourceUrl: null, providers: null,
});

const CATALOG = new Map([
  ["2024", archive(2024)],
  ["2025", archive(2025)],
  ["2026", Object.freeze({
    ...archive(2026), start: "2026-01-01", end: "2026-12-31",
    providers: Object.freeze({
      espn: Object.freeze({ year: 2026, scoreDates: "2026", standingsSeason: 2026, standingsType: 1, slug: "regular-season", seasonType: 13846, includePostseason: true }),
      opta: Object.freeze({ year: 2026, seasonId: "MLS-SEA-0001KA" }),
      asa: Object.freeze({ seasonName: 2026 }),
    }),
  })],
  ["2027-sprint", Object.freeze({
    id: "2027-sprint", label: "2027 Sprint", kind: "sprint", table: "conferences", regularSeasonMatches: 14,
    start: "2027-02-19", end: "2027-05-08", window: "February 19 to May 8, 2027 (regular season)",
    divisions: null, sourceUrl: SPRINT_URL, providers: null,
    // Verified preseason discovery. These selectors are not sufficient to enable stats.
    scheduleProviders: Object.freeze({
      espn: Object.freeze({ year: 2027, scoreDates: "2027", seasonType: 14628, slug: "sprint-season", announcedFixtures: 210 }),
    }),
    discoveredOptaSeasonId: "MLS-SEA-0002KB",
  })],
  ["2027-28", Object.freeze({
    id: "2027-28", label: "2027–28", kind: "standard", table: "single-table", regularSeasonMatches: 34,
    start: null, end: null, window: "July 2027 to May 2028 (including playoffs)",
    divisions: DIVISIONS_2027_28, sourceUrl: FORMAT_URL, providers: null,
  })],
  ["2028-29", Object.freeze({
    id: "2028-29", label: "2028–29", kind: "standard", table: "single-table", regularSeasonMatches: null,
    start: null, end: null, window: "Summer-to-spring calendar; dates to be announced",
    divisions: null, sourceUrl: "https://www.mlssoccer.com/news/mls-to-align-calendar-with-top-leagues-around-world",
    providers: null,
  })],
]);

function seasonConfig(id) {
  if (typeof id !== "number" && typeof id !== "string") return null;
  return CATALOG.get(String(id)) || null;
}

function divisionFor(id, team) {
  const divisions = seasonConfig(id)?.divisions;
  return divisions ? Object.keys(divisions).find(name => divisions[name].includes(team)) || null : null;
}

// Old untagged ranking/editorial artifacts belong to the only season that generated them.
function auxiliarySeasonMatches(record, id) {
  const season = seasonConfig(id);
  if (!season || !record || typeof record !== "object") return false;
  return record.season == null ? season.id === 2026 : seasonConfig(record.season)?.id === season.id;
}

const easternDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
function feedWindowContains(id, instant) {
  const record = seasonConfig(id);
  if (!record?.providers || !record.start || !record.end || instant == null) return false;
  const date = new Date(instant);
  if (!Number.isFinite(date.getTime())) return false;
  const fields = Object.fromEntries(easternDay.formatToParts(date).map(p => [p.type, p.value]));
  const day = fields.year + "-" + fields.month + "-" + fields.day;
  return day >= record.start && day <= record.end;
}

module.exports = { feedWindowContains, auxiliarySeasonMatches, CURRENT_SEASON, PUBLISHED_SEASONS, UPCOMING_SEASONS, DIVISIONS_2027_28, seasonConfig, divisionFor };
