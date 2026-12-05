// ESPN can supply standings and rosters while returning no usable player boxscores.
function measureEspnBoxscores(discovered, processed, scoreboardFailures) {
  const status = discovered > 0 && processed === discovered && scoreboardFailures === 0 ? "ok" : "degraded";
  return { status, discovered, processed, scoreboardFailures };
}

function completedEspnRegularSeasonGames(data, season, limit) {
  const events = data?.events;
  // A capped or malformed response cannot prove the whole season was measured.
  if (!Array.isArray(events) || events.length >= limit ||
      events.some(event => event?.season?.year !== season || !event.season.slug)) {
    throw new Error("Incomplete ESPN season scoreboard response");
  }
  return [...new Set(events.filter(event =>
    event.season.slug === "regular-season" && event.competitions?.[0]?.status?.type?.completed && event.id
  ).map(event => event.id))];
}

function hasEspnAppearance(entry) {
  if (!entry?.athlete?.displayName || !Array.isArray(entry.stats) || !entry.stats.length) return false;
  const appearances = entry.stats.find(stat => stat.name === "appearances");
  return appearances?.value == null ? Boolean(entry.starter || entry.subbedIn) : Number(appearances.value) > 0;
}

function hasEspnPlayerStats(roster) {
  return Array.isArray(roster) && roster.some(hasEspnAppearance);
}

function espnBoxscoreHealth(coverage) {
  if (!coverage) return { status: "unknown", label: "Coverage unverified", warning: "ESPN match-stat coverage was not measured on the last refresh." };
  const { status, discovered, processed, scoreboardFailures } = measureEspnBoxscores(
    coverage.discovered, coverage.processed, coverage.scoreboardFailures
  );
  const label = discovered > 0 ? `${processed} of ${discovered} discovered matches` : "No completed matches found";
  const detail = scoreboardFailures ? `; ${scoreboardFailures} scoreboard requests failed` : "";
  return { status, label: label + detail, warning: status === "ok" ? null : `ESPN match stats are incomplete (${label}${detail}). Player match logs and recent form may be missing.` };
}

module.exports = { espnBoxscoreHealth, hasEspnPlayerStats, measureEspnBoxscores, completedEspnRegularSeasonGames, hasEspnAppearance };
