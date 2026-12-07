// Search labels only. Identity matching is deliberately kept in analytics/identity.mjs.
// Several Latin letters do not decompose into a base letter plus a mark.
const plainLatin = { ł:"l", ø:"o", đ:"d", ð:"d", þ:"th", æ:"ae", œ:"oe", ß:"ss", ı:"i" };
const foldSearch = value => String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[łøđðþæœßı]/gu, letter => plainLatin[letter]).trim();

export function searchPlayers(players, query, limit) {
  const term = foldSearch(query);
  if (term.length < 2) return [];
  return players.filter(player =>
    [player.name, player.team, player.teamName].some(value => foldSearch(value).includes(term))
  ).slice(0, limit);
}

export function sourceAge(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

export function meanKnownAge(players) {
  let sum = 0, count = 0;
  for (const player of players) {
    const age = sourceAge(player.age);
    if (age !== null) { sum += age; count++; }
  }
  return count ? (sum / count).toFixed(1) : null;
}

// These raw cache fields carry their own coverage. Do not take values from the
// grading adapter: it supplies defaults and accepts legacy archive aliases.
const knownCount = value => typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;

export function formatShots(player) {
  const shots = knownCount(player?.shots), onTarget = knownCount(player?.shotsOnTarget);
  return shots === null && onTarget === null ? "—" : `${shots ?? "—"}/${onTarget ?? "—"}`;
}

export function playerDisplayMetrics(row, currentSeason) {
  // The legacy archive importer wrote zero for discipline without sourcing it.
  const sourcedDiscipline = currentSeason || row.matchLogCoverage != null;
  return {
    mins: currentSeason && row.minutesSource === null ? null : knownCount(row.m),
    difficultPasses: currentSeason ? knownCount(row.dfp) : null,
    nutmegs: currentSeason ? knownCount(row.nut) : null,
    fouls: sourcedDiscipline ? knownCount(row.fl) : null,
    yellowCards: sourcedDiscipline ? knownCount(row.yc) : null,
    redCards: sourcedDiscipline ? knownCount(row.rc) : null,
    matchLog: Array.isArray(row.matchLog) ? row.matchLog.map(m => currentSeason && m?.source !== "MLS" && m?.mins != null ? {...m,mins:null} : m) : [],
    matchLogCoverage: row.matchLogCoverage ?? null,
    matchGoalCoverage: row.matchGoalCoverage ?? null,
    games: currentSeason ? knownCount(row.games) : null,
  };
}

export function hasPlayed(player, minMinutes = 0) {
  return Number.isFinite(player.mins) && player.mins > 0 && player.mins >= minMinutes;
}

// Count the rows users can actually inspect. The expected count comes only from
// a verified coverage envelope, never from minutes or a fallback appearances field.
export function matchLogSummary(player, { archive = false } = {}) {
  const logged = Array.isArray(player.matchLog) ? player.matchLog.length : 0;
  const coverage = player.matchLogCoverage;
  const expected = knownCount(coverage?.expected);
  if (!logged && archive && !coverage) return {
    kind: "archive", logged, title: "Match logs not available in this archive",
    detail: "Season totals can still be available. This archive entry does not include match-by-match box scores.",
  };
  if (expected === 0 && logged === 0) return {
    kind: "none", logged, title: "No appearances to log",
    detail: "The season record confirms zero appearances.",
  };
  if (expected != null && logged <= expected) {
    const complete = logged === expected;
    return {
      kind: complete ? "complete" : logged ? "partial" : "missing", logged,
      title: `${logged} of ${expected} matches logged`,
      detail: complete ? "There is a box score for every verified appearance."
        : logged ? "Only the recorded appearances contribute to match form."
        : "Appearances are verified, but no match box scores are available.",
    };
  }
  return {
    kind: "unknown", logged,
    title: logged === 1 ? "1 match logged" : logged ? `${logged} matches logged` : "No match logs available",
    detail: expected != null ? "The reported appearances do not match the available logs, so coverage cannot be confirmed."
      : "Total appearances could not be verified.",
  };
}

export function sourceHeight(value) {
  return Number.isFinite(value) && value >= 120 && value <= 240 ? value : null;
}

export function formatHeight(value) {
  const cm = sourceHeight(value);
  if (cm === null) return "—";
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)}′${inches % 12}″`;
}

const rate = value => Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
export const formatPct = value => value == null ? "—" : `${value.toFixed(1)}%`;
export function passingDisplay(row, current) {
  // Old exports used a zero sentinel. New exports mark the actual ASA observations.
  const legacyAsa = current ? !!row.ids?.asa : row.xppSrc === "asa:xpass_completion_percentage";
  const observed = rate(Object.hasOwn(row,"asaPassPct") ? row.asaPassPct : legacyAsa && row.pp > 0 ? row.pp : null);
  const expected = rate(Object.hasOwn(row,"asaXPassPct") ? row.asaXPassPct : legacyAsa && row.xpp > 0 ? row.xpp : null);
  const opta = current ? rate(row.optaPassPct) : null;
  return {
    passComp: observed ?? opta,
    passSource: observed !== null ? "ASA" : opta !== null ? "MLS (Opta)" : null,
    xPassComp: expected,
    passAboveExp: observed !== null && expected !== null ? (observed-expected).toFixed(1) : null,
  };
}

export function keeperDisplay(row, current) {
  const data = current ? row.keeperCounts : null;
  return {
    saves: knownCount(data?.saves),
    cleanSheets: knownCount(data?.cleanSheets),
    goalsConceded: knownCount(data?.goalsConceded),
  };
}

// Snapshot estimates more than a month old aren't used to rank bargains.
export function rankableMarketValue(player, now = Date.now()) {
  const days = (now - Date.parse(player.marketValueAsOf)) / 86400000;
  return !player.departed && player.marketValue > 0 && days >= 0 && days <= 30;
}
