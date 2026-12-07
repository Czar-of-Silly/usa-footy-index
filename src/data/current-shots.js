// Keep season and match shot counts on the same MLS/Opta definition whenever
// possible. Different providers count blocked and reclassified shots differently.
const { officialCount } = require("./advanced-counts.js");

const SHOT_SOURCES = Object.freeze({ season:"MLS (Opta)", logs:"MLS match logs", asa:"ASA", espn:"ESPN" });
const count = n => Number.isSafeInteger(n) && n >= 0;
function pair(sh, so) {
  return count(sh) && count(so) && so <= sh ? { sh, so } : null;
}

function completeLogShots(log, appearances, source) {
  if (!count(appearances) || appearances < 1 || !Array.isArray(log) || log.length !== appearances) return null;
  const events = new Set(), matchIds = new Set();
  let sh = 0, so = 0;
  for (const row of log) {
    const id = String(row?.eventId ?? "");
    if (!/^\d+$/.test(id) || events.has(id) || !pair(row.sh, row.sot) ||
        row.source !== source || (source === "MLS" &&
          (!/^MLS-MAT-[A-Z0-9]+$/.test(row.matchId ?? "") || matchIds.has(row.matchId)))) return null;
    events.add(id);
    if (source === "MLS") matchIds.add(row.matchId);
    sh += row.sh;
    so += row.sot;
  }
  return pair(sh, so);
}

// Compare only complete, measured MLS box scores against the same provider's
// season counts. It is not a conflict when another source defines shots differently.
function matchShotConflict(log, appearances, official) {
  const totals = completeLogShots(log, appearances, "MLS");
  if (!totals || !official || totals.sh === official.sh && totals.so === official.so) return null;
  return { observed: [totals.sh, totals.so], expected: [official.sh, official.so] };
}

function currentShots(cache, season, playerId, { matchLog, appearances, asa, espnLog } = {}) {
  const seasonShots = pair(officialCount(cache, season, playerId, "shots_at_goal_sum"),
    officialCount(cache, season, playerId, "shots_on_target"));
  if (seasonShots) return { ...seasonShots, shotSource:SHOT_SOURCES.season,
    matchShotCoverage:matchShotConflict(matchLog, appearances, seasonShots) };
  const logShots = completeLogShots(matchLog, appearances, "MLS");
  if (logShots) return { ...logShots, shotSource:SHOT_SOURCES.logs, matchShotCoverage:null };
  const asaShots = pair(asa?.shots, asa?.sot);
  if (asaShots) return { ...asaShots, shotSource:SHOT_SOURCES.asa, matchShotCoverage:null };
  const espnShots = completeLogShots(espnLog, appearances, "ESPN");
  if (espnShots) return { ...espnShots, shotSource:SHOT_SOURCES.espn, matchShotCoverage:null };
  return { sh:null, so:null, shotSource:null, matchShotCoverage:null };
}

// Catch an unlabeled fallback, invalid numbers, and any unreported disagreement
// in complete same-source reports. An accurately flagged Opta source discrepancy
// isn't an invalid cache: keeping the published season number is appropriate.
function validShotEvidence(row) {
  // Files predating the shot provenance field remain readable.
  if (!Object.hasOwn(row, "shotSource")) return !Object.hasOwn(row, "matchShotCoverage");
  if (row.shotSource === null) return row.sh === null && row.so === null && row.matchShotCoverage === null;
  if (!Object.values(SHOT_SOURCES).includes(row.shotSource) || !pair(row.sh,row.so)) return false;
  const log = completeLogShots(row.matchLog, row.matchLogCoverage?.expected, "MLS");
  if (row.shotSource === SHOT_SOURCES.logs && (row.sh !== log?.sh || row.so !== log?.so)) return false;
  const expected = row.shotSource === SHOT_SOURCES.season ?
    matchShotConflict(row.matchLog,row.matchLogCoverage?.expected,row) : null;
  const actual = row.matchShotCoverage;
  return expected === null ? actual === null :
    ["observed","expected"].every(k=>Array.isArray(actual?.[k]) &&
      actual[k].length===2 && actual[k].every((v,i)=>v===expected[k][i]));
}

module.exports = { SHOT_SOURCES, currentShots, validShotEvidence };
