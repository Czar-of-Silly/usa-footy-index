const validWeightKg = kg => Number.isFinite(kg) && kg >= 35 && kg <= 180 ? kg : null;
function espnPoundsToKg(lb) {
  return Number.isFinite(lb) ? validWeightKg(Math.round(lb * 0.45359237 * 100) / 100) : null;
}
function indexRosterWeights(roster) {
  const byId = new Map();
  for (const {espnId, wt} of roster) {
    const kg = validWeightKg(wt);
    if (!espnId || kg === null) continue;
    const id = String(espnId);
    byId.set(id, !byId.has(id) || byId.get(id) === kg ? kg : null);
  }
  return byId;
}
function publishedRosterWeight(mlsKg, verifiedEspnId, espnWeights) {
  const official = validWeightKg(mlsKg);
  if (official !== null) return {wt:official, wtSource:"MLS"};
  // Only use the already-verified provider ID; never infer a weight from a name.
  const fallback = verifiedEspnId ? espnWeights.get(String(verifiedEspnId)) : null;
  return fallback != null ? {wt:fallback, wtSource:"ESPN"} : {wt:null, wtSource:null};
}
module.exports = {espnPoundsToKg,indexRosterWeights,publishedRosterWeight};
