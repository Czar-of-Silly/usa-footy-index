// A record must resolve to one normalized full name on the same MLS club.
const normalize = s => String(s ?? "").normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const clubs = {
  ATL:"Atlanta United Football Club", ATX:"Austin FC", CLT:"Charlotte Football Club",
  CHI:"Chicago Fire Soccer Club", CIN:"Football Club Cincinnati", COL:"Colorado Rapids",
  CLB:"Columbus Crew", DAL:"FC Dallas", DC:"D.C. United", HOU:"Houston Dynamo",
  SKC:"Sporting Kansas City", LA:"Los Angeles Galaxy", LAFC:"Los Angeles Football Club",
  MIA:"Club Internacional de Fútbol Miami", MIN:"Minnesota United FC", MTL:"Club de Foot Montréal",
  NSH:"Nashville SC", NE:"New England Revolution", NYC:"New York City Football Club",
  ORL:"Orlando City Soccer Club", PHI:"Philadelphia Union", POR:"Portland Timbers",
  RSL:"Real Salt Lake", RBNY:"Red Bull New York", SD:"San Diego Football Club",
  SJ:"San Jose Earthquakes", SEA:"Seattle Sounders FC", STL:"St. Louis City Soccer Club",
  TOR:"Toronto FC", VAN:"Vancouver Whitecaps FC",
};
const clubCodes = new Map(Object.entries(clubs).map(([code, name])=>[normalize(name),code]));
const aliases = {
  "MIA|leo messi":"Lionel Messi",
  "ATL|aleksey miranchuk":"Alexey Miranchuk",
  "NE|leo campana":"Leonardo Campana",
  "CLB|yevhen cheberko":"Yevgen Cheberko",
  "DC|joao peglow":"Peglow",
};
const key = (club,name)=>club+"|"+normalize(name);
const expireDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(Date.parse(value)) ? value : null;
function applyMarketValues(cache, store) {
  const entries = new Map();
  for (const entry of store?.entries ?? []) {
    const club = clubCodes.get(normalize(entry.club));
    if (!club || !normalize(entry.name)) continue;
    const k = key(club, entry.name);
    entries.set(k, entries.has(k) ? null : entry);
  }
  const playerKey = p => key(p.t, aliases[key(p.t,p.n)] || p.n);
  const counts = new Map();
  for (const p of cache.players) {
    if (p.departed) continue;
    const k = playerKey(p); counts.set(k,(counts.get(k)||0)+1);
  }
  const asOf = expireDate(store?.asOf);
  let matched = 0;
  for (const p of cache.players) {
    // Prior snapshots could hold a value and contract from a different person.
    const k = playerKey(p), hit = !p.departed && counts.get(k) === 1 && entries.get(k);
    p.mv = 0;
    delete p.mvAsOf;
    delete p.contractExpiry;
    if (!asOf || !hit || !Number.isFinite(hit.mvUsd) || hit.mvUsd <= 0) continue;
    p.mv = hit.mvUsd; p.mvAsOf = asOf; matched++;
    const expiry = expireDate(hit.contractExpiry);
    if (expiry) p.contractExpiry = expiry;
  }
  return matched;
}
function freshDate(date, now, maxDays) {
  const stamp = expireDate(date);
  const age = stamp ? (now - Date.parse(stamp))/86400000 : Infinity;
  return age >= 0 && age < maxDays;
}
module.exports = { applyMarketValues, freshDate };
