// Read regular-season goals and primary assists without treating missing data as zero.
const MLS_REGULAR_SEASON = "MLS-COM-000001";
const count = value => Number.isInteger(value) && value >= 0 ? value : null;

function mlsScoring(cache, year, id) {
  const meta = cache?.meta;
  if (!id || meta?.competition_id !== MLS_REGULAR_SEASON || !meta.season_id) return {};
  // Older caches kept only the first club row; they cannot prove a season total.
  const rows = cache.scoringStints?.[id];
  if (!Array.isArray(rows) || !rows.length || !rows.every(row =>
    row?.player_id === id && row.competition_id === meta.competition_id &&
    row.season_id === meta.season_id && row.season === year && row.team_id
  )) return {};
  const byTeam = new Map();
  for (const row of rows) {
    const key = row.team_id;
    const pair = [count(row.goals), count(row.assists)];
    const prev = byTeam.get(key);
    if (prev && (prev[0] !== pair[0] || prev[1] !== pair[1])) return {};
    byTeam.set(key, pair);
  }
  const total = i => {
    const values = [...byTeam.values()].map(pair => pair[i]);
    return values.includes(null) ? null : values.reduce((a, b) => a + b, 0);
  };
  return { goals: total(0), assists: total(1) };
}

function currentScoring(cache, year, id, asa) {
  const official = mlsScoring(cache, year, id);
  return {
    g: official.goals ?? count(asa?.goals),
    as: official.assists ?? count(asa?.assists),
  };
}

// Match renamed players by canonical ID, not their spelling. Names are used only
// to retain compatibility with older cache rows lacking a canonical ID.
function retainMissingPlayers(current, previous, historicalSalaryIds = new Set()) {
  const ids = new Set();
  const idlessNames = new Set();
  const allNames = new Set();
  const observe = p => {
    if (p.sportecId) ids.add(p.sportecId);
    else idlessNames.add(p.n);
    allNames.add(p.n);
  };
  current.forEach(observe);
  const retained = [];
  for (const p of previous) {
    if (!p?.n || ((p.m || 0) < 1 && !p.departed && !p.missingRuns &&
        !historicalSalaryIds.has(p.sportecId))) continue;
    if (p.sportecId ? ids.has(p.sportecId) || idlessNames.has(p.n) : allNames.has(p.n)) continue;
    observe(p);
    const missingRuns = (p.missingRuns || 0) + 1;
    retained.push({ ...p, missingRuns, ...(missingRuns >= 2 && { departed: true }) });
  }
  return retained;
}

function uniqueRosterPlayers(players) {
  const seen = new Set();
  return players.filter(p => {
    if (!p.sportecId || !(p.clubSportecId || p.clubAbbr)) return true;
    const key = JSON.stringify([p.sportecId, p.clubSportecId || p.clubAbbr]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

module.exports = { MLS_REGULAR_SEASON, currentScoring, retainMissingPlayers, uniqueRosterPlayers };
