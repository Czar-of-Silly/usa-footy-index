// Presentation only: playoff scores never enter regular-season form or ratings.
export function homePlayoffSlate(games, { club, now = Date.now(), limit = 4 } = {}) {
  const valid = (games || []).filter(g => Number.isFinite(Date.parse(g.date)) &&
    (!club || g.home === club || g.away === club));
  const date = g => Date.parse(g.date);
  return {
    upcoming: valid.filter(g => !g.completed && !/postpon|cancel|abandon|suspend/i.test(g.status || "") &&
      (g.inProgress || date(g) >= now)).sort((a, b) => date(a) - date(b)).slice(0, limit),
    latest: valid.filter(g => g.completed && [g.home, g.away].includes(g.winner) &&
      [g.homeScore, g.awayScore].every(s => Number.isInteger(s) && s >= 0))
      .sort((a, b) => date(b) - date(a)).slice(0, limit),
  };
}

export function playoffScoreLine(g) {
  if (g.homeScore == null || g.awayScore == null) return g.home + " vs " + g.away;
  const pens = g.completed && Number.isInteger(g.homePens) && Number.isInteger(g.awayPens)
    ? ` (${g.homePens}–${g.awayPens} pens)` : "";
  return `${g.home} ${g.homeScore}–${g.awayScore} ${g.away}${pens}`;
}
