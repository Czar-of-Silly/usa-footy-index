// An incomplete score alone is not evidence of a future match. Use only
// the scheduled states supplied by the trusted fixture inputs.
const scheduledStatus = /^(?:scheduled|pre[ -]?game|status_scheduled)$/i;
export function isUpcomingFixture(game, now = Date.now()) {
  return !!game?.id && typeof game.home === "string" && !!game.home &&
    typeof game.away === "string" && !!game.away && game.home !== game.away &&
    !game.completed && !game.inProgress && scheduledStatus.test(String(game.status ?? "").trim()) &&
    Number.isFinite(now) && Date.parse(game.date) > now;
}

export function findUpcomingFixture(games, a, b, now = Date.now()) {
  if (!a || !b || a === b) return null;
  return (games ?? []).filter(g => isUpcomingFixture(g, now) &&
    ((g.home === a && g.away === b) || (g.home === b && g.away === a)))
    .sort((x,y) => Date.parse(x.date)-Date.parse(y.date) || String(x.id).localeCompare(String(y.id)))[0] ?? null;
}
