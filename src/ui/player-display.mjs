// Search labels only. Identity matching is deliberately kept in analytics/identity.mjs.
const foldSearch = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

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

export function playerDisplayMetrics(row, currentSeason) {
  return {
    mins: knownCount(row.m),
    difficultPasses: currentSeason ? knownCount(row.dfp) : null,
    nutmegs: currentSeason ? knownCount(row.nut) : null,
    fouls: knownCount(row.fl),
    yellowCards: knownCount(row.yc),
    redCards: knownCount(row.rc),
    matchLog: Array.isArray(row.matchLog) ? row.matchLog : [],
    matchLogCoverage: row.matchLogCoverage ?? null,
    games: currentSeason ? knownCount(row.games) : null,
  };
}

export function hasPlayed(player, minMinutes = 0) {
  return Number.isFinite(player.mins) && player.mins > 0 && player.mins >= minMinutes;
}
