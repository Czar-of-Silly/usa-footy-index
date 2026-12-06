// MLS roster heights are centimetres; ESPN roster heights are inches.
const validHeight = cm => Number.isFinite(cm) && cm >= 120 && cm <= 240 ? cm : null;
function espnInchesToCm(inches) {
  return Number.isFinite(inches) ? validHeight(Math.round(inches * 2.54)) : null;
}
function indexRosterHeights(roster) {
  const byId = new Map();
  for (const {espnId,ht} of roster) {
    const cm = validHeight(ht);
    if (!espnId || cm === null) continue;
    const id = String(espnId);
    byId.set(id, !byId.has(id) || byId.get(id) === cm ? cm : null);
  }
  return byId;
}
function publishedRosterHeight(mlsCm, verifiedEspnId, espnHeights) {
  const official = validHeight(mlsCm);
  if (official !== null) return {ht:official, htSource:"MLS"};
  const fallback = verifiedEspnId ? espnHeights.get(String(verifiedEspnId)) : null;
  return fallback != null ? {ht:fallback, htSource:"ESPN"} : {ht:null, htSource:null};
}
module.exports = {espnInchesToCm,indexRosterHeights,publishedRosterHeight};
