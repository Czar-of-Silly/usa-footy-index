// Transfermarkt mirrors are optional, but a short/partly synchronized download
// must never replace an already accepted valuation store.
const {applyMarketValues, validDate} = require("./market-values.js");

function indexStore(store) {
  const index = new Map();
  for (const entry of store?.entries ?? []) {
    if (!/^\d+$/.test(entry.playerId ?? "") || !entry.name?.trim() || !entry.club?.trim() ||
        !Number.isFinite(entry.mvEur) || entry.mvEur <= 0 ||
        !Number.isFinite(entry.mvUsd) || entry.mvUsd <= 0 || index.has(entry.playerId))
      throw new Error("Invalid or duplicate Transfermarkt player record");
    index.set(entry.playerId,entry);
  }
  return index;
}

function assertMarketStore(next, prior) {
  const entries = indexStore(next), previous = indexStore(prior);
  const dated = [...entries.values()].filter(e=>validDate(e.valuationAsOf)).length;
  if (!entries.size || next.count !== entries.size || next.dated !== dated ||
      !validDate(next.checkedAt) || !validDate(next.historyCheckedAt) ||
      next.historyCheckedAt > next.checkedAt || (prior?.checkedAt && next.checkedAt < prior.checkedAt) ||
      [...entries.values()].some(e=>e.valuationAsOf != null &&
        (!validDate(e.valuationAsOf) || e.valuationAsOf > next.historyCheckedAt)))
    throw new Error("Incoherent Transfermarkt snapshot metadata");
  if (!previous.size) return;
  // Absolute floors would not detect a third of a normal MLS file going missing.
  // Bound turnover, counting retained provider IDs even if they moved clubs.
  const same = [...previous.keys()].filter(id=>entries.has(id)).length;
  if (same < Math.ceil(previous.size*0.9))
    throw new Error(`Partial Transfermarkt download: retained ${same}/${previous.size} prior provider IDs`);
  const clubCounts = records => {
    const counts = new Map();
    for (const {club} of records.values()) counts.set(club,(counts.get(club)||0)+1);
    return counts;
  };
  const currentClubs = clubCounts(entries);
  for (const [club,count] of clubCounts(previous)) {
    if ((currentClubs.get(club) || 0) < Math.ceil(count*0.65))
      throw new Error(`Partial Transfermarkt download: coverage fell for ${club}`);
  }
  for (const [id,old] of previous) {
    const entry = entries.get(id), date = validDate(old.valuationAsOf);
    if (entry && date && (!entry.valuationAsOf || entry.valuationAsOf < date))
      throw new Error(`Transfermarkt valuation history lost the last verified date for player ${id}`);
  }
}

function acceptMarketDownload(store, entries, today, season, eurToUsd) {
  const sameScope = store?.season == null || store.season === season;
  const previous = sameScope ? indexStore(store) : new Map();
  // A syntactically valid history export can still be incomplete. Coverage
  // counts actual corroboration, not dates inherited from a prior snapshot.
  const independentlyDated = entries.filter(e=>validDate(e.valuationAsOf)).length;
  if (independentlyDated < Math.ceil(entries.length * 0.9))
    throw new Error(`Partial Transfermarkt valuation history: covered ${independentlyDated}/${entries.length} current records`);
  const merged = entries.map(entry=>{
    const prior = previous.get(entry.playerId), previousDate = validDate(prior?.valuationAsOf);
    if (!previousDate || (entry.valuationAsOf && entry.valuationAsOf >= previousDate)) return entry;
    // Carry an independently dated observation only when the provider identity
    // and EUR amount still agree. Do not re-date it to the download timestamp.
    return entry.mvEur === prior.mvEur ? {...entry,valuationAsOf:previousDate} : entry;
  });
  const next = {season,checkedAt:today,historyCheckedAt:today,source:"dcaribou/transfermarkt-datasets",
    eurToUsd,count:merged.length,dated:merged.filter(e=>validDate(e.valuationAsOf)).length,entries:merged};
  assertMarketStore(next,sameScope ? store : null);
  return next;
}

function assertPublishedMarket(cache, store, previous, priorStore) {
  const sameSeason = cache.season === previous?.season;
  assertMarketStore(store,sameSeason ? priorStore : null);
  if (store.season != null && store.season !== cache.season && store.season !== priorStore?.season)
    throw new Error("Transfermarkt snapshot does not match the current or last accepted season");
  const expected = {players:cache.players.map(p=>({...p}))};
  applyMarketValues(expected,store);
  for (let i=0; i<cache.players.length; i++) {
    const p = cache.players[i], match = expected.players[i];
    if ((p.mv ?? 0) !== match.mv || (p.mvAsOf ?? null) !== (match.mvAsOf ?? null) ||
        p.contractExpiry != null)
      throw new Error(`Published market estimate does not match the verified store: ${p.n} (${p.t})`);
  }
  if (!sameSeason) return;
  const playerId = p=>p.sportecId || p.ids?.sportec;
  const oldValues = new Map(previous.players.filter(p=>playerId(p) && !p.departed && p.mv > 0)
    .map(p=>[playerId(p),p]));
  for (const p of cache.players) {
    const old = !p.departed && oldValues.get(playerId(p));
    // Club changes and departures are supplied by the independent current MLS
    // roster, so never carry old club/name matches to a player at a new club.
    if (old && old.t === p.t && (!(p.mv > 0) || (old.mvAsOf && (!p.mvAsOf || p.mvAsOf < old.mvAsOf))))
      throw new Error(`Lost a matched Transfermarkt estimate for continuing player ${p.n} (${p.t})`);
  }
}

module.exports = {acceptMarketDownload, assertMarketStore, assertPublishedMarket};
