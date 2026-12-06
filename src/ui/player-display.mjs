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
