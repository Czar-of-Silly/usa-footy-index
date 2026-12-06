const KEY = "golden-boot";

function isGoalRace(article) {
  return article?.key === KEY || /\bgolden boot\b|\bscoring (?:race|leaders?|charts?)\b|\bgoals? (?:race|leaders?|charts?)\b/i
    .test([article?.kicker, article?.headline, article?.dek, article?.body].join(" "));
}

function list(names) {
  return new Intl.ListFormat("en", { type: "conjunction" }).format(names);
}

function goldenBootBrief(cache, previous, now) {
  const players = (cache.players || []).filter(p => p.n && Number.isInteger(p.g) && p.g > 0)
    .sort((a, b) => b.g - a.g || a.n.localeCompare(b.n, "en"));
  if (!players.length) return null;

  const top = players[0];
  const ties = players.filter(p => p.g === top.g);
  const next = players.find(p => p.g < top.g);
  const clubs = new Map((cache.standings || []).map(s => [s.team, s.name || s.team]));
  const row = p => `${p.n}${p.t ? ` (${clubs.get(p.t) || p.t})` : ""}: ${p.g}`;
  const gap = next ? top.g - next.g : null;
  const summary = ties.length > 1
    ? `${list(ties.map(p => p.n))} share the scoring lead on ${top.g} goals.`
    : `${top.n} has ${top.g} goals${next ? `, ${gap} clear of ${next.n}` : ""}.`;
  const article = {
    key: KEY,
    kicker: "Stat Race · Golden Boot",
    headline: ties.length > 1 ? `Scoring lead tied at ${top.g} goals` : `${top.n} leads with ${top.g} goals`,
    dek: summary,
    body: `${summary} The top totals in the season's MLS scoring table: ${players.slice(0, Math.max(3, ties.length)).map(row).join("; ")}.`,
    status: "approved",
  };
  const unchanged = previous?.key === KEY && Object.keys(article).every(k => previous[k] === article[k]);
  // A fresh stats snapshot re-verifies an unchanged brief; rerunning the same
  // snapshot does not make old standings appear newly published.
  const snapshot = Number.isFinite(Date.parse(cache.generated)) ? cache.generated : null;
  return { ...article, created: snapshot || (unchanged && previous.created ? previous.created : now) };
}

module.exports = { goldenBootBrief, isGoalRace };
