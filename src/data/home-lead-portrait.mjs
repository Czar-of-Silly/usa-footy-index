// Only recognize the verified editorial generator's single-leader templates.
const stories = {
  "golden-boot": { field: "recordedGoals", label: "goals" },
  assists: { field: "assists", label: "primary assists" },
};

export function editorialLeadPlayer(article, players, season) {
  if (!article || article.status !== "approved" || article.editorialSource !== "verified-data" ||
      !Number.isSafeInteger(season) || article.season !== season || !Array.isArray(players) ||
      !Object.hasOwn(stories, article.key)) return null;

  const { field, label } = stories[article.key];
  let winner = null, high = 0, tied = false;
  for (const player of players) {
    const value = player?.[field];
    if (!Number.isSafeInteger(value) || value <= 0 || value < high) continue;
    if (value === high) { tied = true; continue; }
    winner = player;
    high = value;
    tied = false;
  }
  if (!winner?.name || tied || article.headline !== `${winner.name} leads with ${high} ${label}`) return null;
  // An ambiguous name alone cannot establish which player the story describes.
  if (players.some(p => p !== winner && p?.name === winner.name)) return null;
  return winner.localHeadshot || winner.headshot ? winner : null;
}
