// Do not substitute similar-looking stats: an Opta difficult pass isn't
// necessarily a progressive pass or a final-third entry, nor is a nutmeg a
// count of carries or of all completed take-ons.
const { MLS_REGULAR_SEASON } = require("./current-scoring.js");
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function officialCount(cache, season, id, metric) {
  const meta = cache?.meta;
  if (!id || meta?.competition_id !== MLS_REGULAR_SEASON || !meta.season_id) return null;
  const isSameSeason = row => row?.player_id === id && row.team_id &&
    row.competition_id === meta.competition_id && row.season_id === meta.season_id && row.season === season;
  const stints = cache.scoringStints?.[id];
  // Older player maps store only the first club row. Never use that value
  // as the season total for a player with unmeasured additional club stints.
  if (!Array.isArray(stints) || !stints.length || !stints.every(isSameSeason)) return null;
  const byTeam = new Map();
  for (const row of stints) {
    let value = count(row[metric]);
    if (stints.length === 1 && !Object.hasOwn(row, metric)) {
      const legacy = cache.players?.[id];
      if (isSameSeason(legacy) && legacy.team_id === row.team_id) value = count(legacy[metric]);
    }
    if (value === null || (byTeam.has(row.team_id) && byTeam.get(row.team_id) !== value)) return null;
    byTeam.set(row.team_id, value);
  }
  return count([...byTeam.values()].reduce((a, b) => a + b, 0));
}

function currentAdvancedCounts(cache, season, id) {
  const difficultPasses = officialCount(cache, season, id, "adv_difficult_passes");
  return {
    dfp: difficultPasses,
    mlsDifficultPasses: difficultPasses,
    nut: officialCount(cache, season, id, "nutmegs"),
    prgp: null,
    ftp: null,
    prgc: null,
    drb: null,
  };
}

module.exports = { currentAdvancedCounts, officialCount };
