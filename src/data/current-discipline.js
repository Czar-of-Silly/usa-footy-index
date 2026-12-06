const { MLS_REGULAR_SEASON } = require("./current-scoring");
const count = n => Number.isInteger(n) && n >= 0 ? n : null;
const fields = ["fouls_sum", "cards_yellow", "cards_yellow_red", "cards_red", "matches_played"];

function verifiedSeasonStints(cache, year, id) {
  const meta = cache?.meta, rows = id && cache?.scoringStints?.[id];
  if (meta?.competition_id !== MLS_REGULAR_SEASON || !meta.season_id || !Array.isArray(rows) || !rows.length) return [];
  if (rows.some(row => !row || row.player_id !== id || row.competition_id !== meta.competition_id ||
    row.season_id !== meta.season_id || row.season !== year || !row.team_id)) return [];
  return rows;
}

function currentDiscipline(cache, year, id) {
  const rows = verifiedSeasonStints(cache, year, id);
  if (!rows.length) return { fl: null, yc: null, rc: null, appearances: null };
  const byTeam = new Map();
  for (const row of rows) {
    // Pre-upgrade caches only store these fields on their first-club record.
    // Only reuse that row for the corresponding club, never the entire season.
    const first = cache.players?.[id];
    const fallback = first?.player_id === id && first?.team_id === row.team_id &&
      first?.season_id === row.season_id && first?.season === year &&
      first?.competition_id === row.competition_id ? first : {};
    const tuple = fields.map(k => count(Object.hasOwn(row, k) ? row[k] : fallback[k]));
    if (byTeam.has(row.team_id)) {
      const prior = byTeam.get(row.team_id);
      for (let i = 0; i < tuple.length; i++) if (tuple[i] !== prior[i]) tuple[i] = null;
    }
    byTeam.set(row.team_id, tuple);
  }
  const sum = i => {
    const values = [...byTeam.values()].map(tuple => tuple[i]);
    return values.includes(null) ? null : values.reduce((a, b) => a + b, 0);
  };
  const secondYellow = sum(2), straightRed = sum(3);
  return { fl: sum(0), yc: sum(1), rc: secondYellow === null || straightRed === null ? null : secondYellow + straightRed,
    appearances: sum(4) };
}
module.exports = { currentDiscipline, verifiedSeasonStints };
