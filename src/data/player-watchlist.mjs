// Saved-player preferences and comparison snapshots never leave this browser.
export const WATCHLIST_KEY = "usfi:player-watchlist:v1";
export const WATCHLIST_LIMIT = 20;

const validKey = /^(?:asa|(?:sportec|opta):\d{4}):[a-z0-9_-]{1,96}$/i;
const cleanId = v => ["string","number"].includes(typeof v) && /^[a-z0-9_-]{1,96}$/i.test(String(v)) ? String(v) : null;
const cleanName = value => typeof value === "string" && value.trim() ? value.trim().slice(0, 150) : null;
const validGrade = value => Number.isFinite(value) && value >= 0 && value <= 100;
const validMinutes = value => Number.isSafeInteger(value) && value >= 450;
const date = value => typeof value === "string" ? Date.parse(value) : NaN;

export function watchPlayerKeys(player, season) {
  if (!Number.isInteger(season) || season < 2000 || season > 9999) return [];
  const ids = player?.ids || {};
  const asa = cleanId(ids.asa), sportec = cleanId(player?.sportecId ?? ids.sportec), opta = cleanId(ids.opta);
  return [
    asa && "asa:" + asa,
    sportec && `sportec:${season}:${sportec}`,
    opta && `opta:${season}:${opta}`,
  ].filter(Boolean);
}

function readPoint(value) {
  if (!value || !Number.isFinite(date(value.generated)) || !Number.isInteger(value.season) ||
      typeof value.method !== "string" || !value.method || value.method.length > 120 ||
      (value.grade !== null && !validGrade(value.grade))) return null;
  const delta = Number.isInteger(value.delta) && Math.abs(value.delta) < 100 && value.delta !== 0 ? value.delta : null;
  const minutes = validMinutes(value.minutes) && value.grade !== null ? value.minutes : null;
  const from = value.from;
  const previous = minutes !== null && delta !== null && from && validMinutes(from.minutes) &&
    from.minutes <= minutes && Number.isInteger(from.grade) && validGrade(from.grade) &&
    value.grade - from.grade === delta && date(from.generated) < date(value.generated) &&
    from.season === value.season && from.method === value.method
    ? { generated:from.generated, season:from.season, method:from.method, grade:from.grade, minutes:from.minutes } : null;
  return { generated:value.generated, season:value.season, method:value.method, grade:value.grade,
    delta:value.grade === null ? null : delta, minutes, from:previous };
}

export function decodeWatchlist(raw) {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    if (data?.v !== 1 || !Array.isArray(data.entries)) return [];
    const seen = new Set();
    return data.entries.slice(0, WATCHLIST_LIMIT).flatMap(e => {
      const name = cleanName(e?.name);
      const keys = Array.isArray(e?.keys) ? [...new Set(e.keys.slice(0, 10).filter(k => typeof k === "string" && validKey.test(k)))] : [];
      if (!name || !keys.includes(e.id) || seen.has(e.id)) return [];
      seen.add(e.id);
      return [{id:e.id, keys, name, point:readPoint(e.point)}];
    });
  } catch { return []; }
}

export const encodeWatchlist = entries => JSON.stringify({v:1, entries});

const asaKey = keys => keys.find(k => k.startsWith("asa:"));
function compatible(keys, candidate) {
  const oldAsa = asaKey(keys), newAsa = asaKey(candidate);
  return (!oldAsa || !newAsa || oldAsa === newAsa) && keys.some(k => candidate.includes(k));
}

export function watchlistIndex(players, season) {
  const index = new Map();
  for (const player of players || []) {
    for (const key of watchPlayerKeys(player, season)) {
      if (!index.has(key)) index.set(key, new Set());
      index.get(key).add(player);
    }
  }
  return index;
}

function resolveEntry(entry, index, season) {
  const hits = new Set();
  for (const key of entry.keys) {
    const claimed = index.get(key);
    if (claimed?.size > 1) return null;
    for (const row of claimed || []) hits.add(row);
  }
  if (hits.size !== 1) return null;
  const row = hits.values().next().value;
  return compatible(entry.keys, watchPlayerKeys(row, season)) ? row : null;
}

export function watchlistSelection(player, entries, index, season) {
  const keys = watchPlayerKeys(player, season);
  const name = cleanName(player?.name);
  if (!keys.length || !name) return { entry:null, canSave:false };
  // Modal entries may be decorated copies of rows (e.g. Similar Players); compare the proven keys.
  const same = entry => watchPlayerKeys(resolveEntry(entry,index,season),season).join("|") === keys.join("|");
  const linked = entries.filter(e => e.keys.some(k => keys.includes(k)));
  if (linked.length) return { entry:linked.find(same) || null, canSave:false };
  return {entry:null, canSave:entries.length < WATCHLIST_LIMIT && same({keys}), keys, name};
}

function snapshotMeta(cacheMeta, season) {
  const method=cacheMeta?.ratingMethod;
  return cacheMeta?.season === season && Number.isFinite(date(cacheMeta.generated)) &&
    typeof method === "string" && method && method.length <= 120
    ? {season, generated:cacheMeta.generated, method}
    : null;
}

function gradeOf(row) { return row?.rated === true && validGrade(row.overall) ? Math.round(row.overall) : null; }

function comparisonGrade(row) {
  return !row?.departed && row?.rosterConfirmed === true && row.mins >= 450 ? gradeOf(row) : null;
}

function advance(point, meta, row) {
  const grade = comparisonGrade(row);
  const minutes = grade !== null && validMinutes(row.mins) ? row.mins : null;
  const sameSeason = point?.season === meta.season;
  if (sameSeason && date(meta.generated) < date(point.generated)) return point;
  // Same refresh may have editorial/coverage corrections. Do not report those as performance moves.
  if (sameSeason && meta.generated === point.generated && meta.method === point.method) {
    if (point.grade !== grade || (point.minutes != null && point.minutes !== minutes))
      return {...meta, grade, delta:null, minutes, from:null};
    return (point.minutes ?? null) === minutes ? point : {...meta, grade, delta:point.delta, minutes, from:null};
  }
  const delta = sameSeason && point.method === meta.method && Number.isFinite(point.grade) && grade !== null &&
    date(meta.generated) > date(point.generated) ? grade - point.grade : null;
  const from = delta && minutes !== null && validMinutes(point?.minutes) && point.minutes <= minutes
    ? {generated:point.generated,season:point.season,method:point.method,grade:point.grade,minutes:point.minutes} : null;
  return {...meta, grade, delta:delta || null, minutes, from};
}

export function advanceWatchlist(entries, index, cacheMeta, season) {
  const meta = snapshotMeta(cacheMeta, season);
  if (!meta) return entries;
  let changed = false;
  const seen = new Set();
  const next = entries.flatMap(entry => {
    const player = resolveEntry(entry,index,season);
    if (player && seen.has(player)) { changed = true; return []; }
    if (player) seen.add(player);
    const aliases = watchPlayerKeys(player,season);
    // Keep the original identifier and verified global alias, not a growing trail of old season IDs.
    const keys = player ? [...new Set([entry.id, asaKey(aliases) || asaKey(entry.keys), ...aliases].filter(Boolean))] : entry.keys;
    const name = cleanName(player?.name) || entry.name;
    const point = advance(entry.point,meta,player);
    if (point === entry.point && name === entry.name && keys.join("|") === entry.keys.join("|")) return entry;
    changed = true;
    return {...entry, name, keys, point};
  });
  return changed ? next : entries;
}

export function watchlistRows(entries, index, cacheMeta, season) {
  const meta = snapshotMeta(cacheMeta, season);
  return entries.map(entry => {
    const player = meta ? resolveEntry(entry,index,season) : null;
    const grade = gradeOf(player);
    const point = meta && advance(entry.point,meta,player);
    const delta = point && point.season === season && point.generated === meta.generated && point.method === meta.method
      ? point.delta : null;
    // Only captured comparisons travel on the card. Legacy storage can retain its
    // private delta label but never invent previous dates or minutes for sharing.
    const verified = delta !== null ? readPoint(point) : null;
    const stockMove = verified?.from && verified.minutes === player?.mins && verified.grade === grade
      ? { season, delta,
          from:{ generated:verified.from.generated, grade:verified.from.grade, minutes:verified.from.minutes },
          to:{ generated:verified.generated, grade:verified.grade, minutes:verified.minutes } } : null;
    return {id:entry.id, name:cleanName(player?.name) || entry.name, player, grade, delta, stockMove,
      provisional:grade !== null && player.mins < 450,
      club:player?.rosterConfirmed === true && !player.departed ? (player.teamName || player.team || null) : null,
      departed:player?.departed === true,
    };
  });
}
