const { officialCount } = require("./advanced-counts.js");
const count = v => Number.isSafeInteger(v) && v >= 0 ? v : null;
function optaDisplay(stats) {
  const attempted = count(stats?.passes_sum), completed = count(stats?.passes_successful_sum);
  return {
    optaPassPct: attempted > 0 && completed !== null && completed <= attempted ? 100 * completed / attempted : null,
    keeperCounts: {
      saves:count(stats?.goalkeeper_saves),
      cleanSheets:count(stats?.clean_sheets),
      goalsConceded:count(stats?.goals_conceded),
    },
  };
}
function optaSeasonDisplay(cache, season, id) {
  const keys = ["passes_sum","passes_successful_sum","goalkeeper_saves","clean_sheets","goals_conceded"];
  return optaDisplay(Object.fromEntries(keys.map(key=>[key,officialCount(cache,season,id,key)])));
}
function rosterLeagueAge(dateOfBirth, year) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth ?? "") || !Number.isFinite(Date.parse(dateOfBirth))) return null;
  const age = Number(year) - Number(dateOfBirth.slice(0,4));
  return Number.isInteger(age) && age >= 14 && age <= 65 ? age : null;
}
module.exports = { optaDisplay, optaSeasonDisplay, rosterLeagueAge };
