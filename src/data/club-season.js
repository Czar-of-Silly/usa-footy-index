// Regular-season scoring follows the official player/club stint, never the roster.
const { verifiedSeasonStints } = require("./current-discipline");
const count = n => Number.isInteger(n) && n >= 0 ? n : null;

function clubSeasonStats(stats, rosters, season, year) {
  const codes = new Map(Object.entries(rosters.teams || {}).map(([id, club]) => [id, club.abbr]));
  if (!codes.size || [...codes.values()].some(x => !x) || new Set(codes.values()).size !== codes.size)
    throw new Error("Incomplete MLS club identity map");
  const clubs = Object.fromEntries([...codes.values()].map(abbr => [abbr, []]));
  for (const id of Object.keys(stats.scoringStints || {})) {
    const stints = verifiedSeasonStints(stats, year, id);
    if (!stints.length) throw new Error("Invalid MLS scoring scope for " + id);
    const rows = new Map();
    for (const s of stints) {
      const abbr = codes.get(s.team_id);
      if (!abbr) throw new Error("Unmapped MLS scoring club: " + s.team_id);
      const row = {id, g:count(s.goals), a:count(s.assists), games:count(s.matches_played),
        played:s.matches_played>0 || s.normalized_player_minutes>0};
      if (rows.has(abbr) && JSON.stringify(rows.get(abbr)) !== JSON.stringify(row))
        throw new Error("Conflicting club scoring for " + id + " at " + abbr);
      rows.set(abbr, row);
    }
    const base = stats.players?.[id];
    for (const [abbr, {played,...row}] of rows) {
      // A verified zero-appearance stint has no on-field contribution.
      if (!played && !row.g && !row.a) continue;
      const name = [base?.player_first_name, base?.player_last_name].filter(Boolean).join(" ");
      clubs[abbr].push({ ...row, ...(name && { name }) });
    }
  }
  return { season, clubs };
}
module.exports = { clubSeasonStats };
