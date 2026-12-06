// The home page's league form uses five real regular-season scores, not the
// truncated recent-fixtures strip or the player grades.
const score = v => typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v;
const validCount = v => Number.isSafeInteger(v) && v >= 0;
const points = { W: 3, D: 1, L: 0 };

function regularSeasonTeamForm(board, completedIds, teams, standings, season) {
  const ids = new Set(completedIds.map(String));
  const clubs = new Map(Object.entries(teams).map(([abbr, club]) => [String(club.id), abbr]));
  const results = new Map();
  const seen = new Set();
  const add = (team, match) => {
    if (!results.has(team)) results.set(team, []);
    results.get(team).push(match);
  };
  for (const event of board.events || []) {
    const id = String(event.id), game = event.competitions?.[0];
    if (!ids.has(id) || seen.has(id) || !game?.status?.type?.completed || !Array.isArray(game.competitors) ||
        game.competitors.length !== 2 || !Number.isFinite(Date.parse(event.date))) continue;
    const home = game.competitors.find(row => row?.homeAway === "home");
    const away = game.competitors.find(row => row?.homeAway === "away");
    const h = clubs.get(String(home?.team?.id)), a = clubs.get(String(away?.team?.id));
    const hs = score(home?.score), as = score(away?.score);
    if (!h || !a || h === a || !validCount(hs) || !validCount(as)) continue;
    seen.add(id);
    add(h, { id, date: event.date, result: hs > as ? "W" : hs === as ? "D" : "L" });
    add(a, { id, date: event.date, result: as > hs ? "W" : hs === as ? "D" : "L" });
  }
  const verified = {};
  for (const s of [...standings].sort((a, b) => a.team.localeCompare(b.team))) {
    const games = results.get(s.team) || [];
    const agrees = [s.w, s.d, s.l, s.pts].every(validCount) &&
      ["W", "D", "L"].every((outcome, i) => games.filter(g => g.result === outcome).length === [s.w, s.d, s.l][i]);
    if (!agrees || games.length < 5) continue;
    const last5 = games.sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id))
      .slice(0, 5).reverse(); // display: oldest to newest
    verified[s.team] = { w: s.w, d: s.d, l: s.l, pts: s.pts, last5 };
  }
  return { season, clubs: verified };
}

function publishedClubForm(data, season, standing) {
  if (data?.season !== season || !standing) return null;
  const row = data.clubs?.[standing.team];
  if (!row || !["w", "d", "l", "pts"].every(k => validCount(row[k]) && row[k] === standing[k]) ||
      !Array.isArray(row.last5) || row.last5.length !== 5) return null;
  const results = row.last5.map(game => game?.result);
  if (!results.every(result => Object.hasOwn(points, result)) || new Set(row.last5.map(game => game?.id)).size !== 5) return null;
  const games = row.w + row.d + row.l;
  if (games < 5) return null;
  const recent = results.reduce((n, result) => n + points[result], 0);
  const delta = +(recent / 5 - row.pts / games).toFixed(2);
  return { results, delta, recent, label: (delta > 0 ? "+" : "") + (delta === 0 ? 0 : delta).toFixed(2) };
}

module.exports = { regularSeasonTeamForm, publishedClubForm };
