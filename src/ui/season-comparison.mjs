import { seasonConfig } from "../season/catalog.js";

// The limited archived import is a property of two datasets, not of whether
// the reader happens to be looking at a season other than the active one.
export function usesLegacyStatsArchive(season) {
  const id = seasonConfig(season)?.id;
  return id === 2024 || id === 2025;
}

export function recordedGoalCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function goalsPer90(goals, minutes) {
  const n = recordedGoalCount(goals);
  return n === null || !Number.isFinite(minutes) || minutes <= 0 ? null : +(n * 90 / minutes).toFixed(2);
}

// These cached fields used zero as a pipeline fallback. Show them on the
// player card only when the row proves the season source was present.
export function recordedExpectedGoals(row) {
  const sources = new Set(typeof row?._src === "string" ? row._src.split("+") : []);
  const decimal = value => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
  const verified = row?.gradeCoverageVersion === 1;
  return {
    recordedXGoals: (verified || sources.has("ASA")) ? decimal(row.xg) : null,
    recordedXAssists: (verified || sources.has("ASA")) ? decimal(row.xa) : null,
    recordedOfficialXg: (verified || sources.has("MLS")) ? decimal(row.oxg) : null,
  };
}

export function seasonComparisonNote(season) {
  const cfg = seasonConfig(season);
  if (!cfg || !Number.isInteger(cfg.regularSeasonMatches)) return null;
  if (cfg.kind === "sprint") {
    return `${cfg.regularSeasonMatches} regular-season matches per club. Compare rates per 90 minutes as well as totals; the Sprint offers fewer matches than a full season.`;
  }
  return `${cfg.regularSeasonMatches} regular-season matches per club. Goals per 90 minutes account for playing time; totals do not.`;
}
