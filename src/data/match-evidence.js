// Season minutes must come from a verified ASA or scoped Opta season record.
// Do not infer minutes from a lineup flag or count an incomplete log as a season total.
const positive = n => Number.isFinite(n) && n >= 1;
function verifiedSeasonMinutes(asa, opta) {
  if (positive(asa)) return { m:Math.round(asa), minutesSource:"ASA" };
  if (positive(opta)) return { m:Math.round(opta), minutesSource:"MLS" };
  return { m:0, minutesSource:opta===0?"MLS":null };
}

function reconcileMatchGoals(log, seasonGoals, appearances) {
  const goalRows = log.filter(row => Number.isInteger(row.g) && row.g >= 0);
  if (!Number.isInteger(seasonGoals) || seasonGoals < 0) return null;
  const sum = goalRows.reduce((a, row) => a + row.g, 0);
  if (sum > seasonGoals || (log.length > 0 && goalRows.length === log.length &&
      log.length === appearances && sum !== seasonGoals))
    return { status:"conflict", observed:sum, expected:seasonGoals };
  return null;
}
module.exports = { verifiedSeasonMinutes, reconcileMatchGoals };
