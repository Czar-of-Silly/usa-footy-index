// Scheduled refresh publication gates, independent of presentation defaults.
const { createHash } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const { verifiedRegularSeasonResults } = require("./regular-season-results.js");
const active = p => p && !p.departed && !p.missingRuns;
const eligible = p => active(p) && p.ids?.asa && p.m >= 90 && Number.isFinite(p.xg);
const covered = {
  goalsAdded: p => ["totalGA","gs","gp","gdr","gdf","gi"].every(k=>Number.isFinite(p[k])),
  xPass: p => ["asaPassPct","asaXPassPct","passAboveExp"].every(k=>Number.isFinite(p[k])),
};
const floors = { goalsAdded:.80, xPass:.90 };
// Keep the historical coverage floors once enough matches have been verified.
function advancedCoverageFloors(matches) {
  if (!Number.isSafeInteger(matches) || matches < 1) throw new Error("No verified fixtures for coverage checks");
  return { minXG:Math.min(300, matches * 6), minOpta:Math.min(200, matches * 8) };
}
const refreshRevision = c => c.coverageRevisionAt ?? c.generated;
const refreshHash = c => createHash("sha256").update(JSON.stringify(c)).digest("hex");

function asaRefreshCoverage(cache, previous) {
  const cohort = cache.players.filter(eligible);
  const current = cache.players.filter(active);
  const bySportec = new Map(current.filter(p=>p.sportecId).map(p=>[p.sportecId,p]));
  const byAsa = new Map(current.filter(p=>p.ids?.asa).map(p=>[p.ids.asa,p]));
  const previousCohort = (previous && previous.season === cache.season ? previous.players || [] : []).filter(eligible);
  const paired = previousCohort.map(p=>[p, p.sportecId ? bySportec.get(p.sportecId) : byAsa.get(p.ids.asa)]).filter(([,p])=>p);
  const coverage = { eligible:cohort.length };
  for (const [name, valid] of Object.entries(covered)) {
    const count = cohort.filter(valid).length;
    // Losing a current ASA identity/xG row doesn't shrink the same-season baseline.
    const comparable = paired.filter(([old])=>valid(old));
    const preserved = comparable.filter(([,p])=>eligible(p) && valid(p)).length;
    coverage[name] = { count, comparable:comparable.length, preserved };
  }
  return coverage;
}

function assertAsaCoverage(cache, previous) {
  const observed = asaRefreshCoverage(cache, previous);
  for (const [name,floor] of Object.entries(floors)) {
    const { count, comparable, preserved } = observed[name];
    if (!observed.eligible || count / observed.eligible < floor ||
        comparable - preserved > Math.max(1, Math.floor(comparable * .05))) {
      throw new Error("ASA " + name + " source coverage regressed: " + count + "/" + observed.eligible +
        " eligible; " + preserved + "/" + comparable + " previously covered players retained");
    }
  }
  return observed;
}

function assertPreservedResults(previous, candidate, season) {
  if (!previous) return; // A deliberately enabled new season does not inherit old-season fixtures.
  if (previous.season !== season || previous.competition !== "regular-season" || !Array.isArray(previous.results))
    throw new Error("Prior results ledger is not a verified same-season file");
  const byId = new Map(candidate.results.map(r=>[r.id,r]));
  for (const old of previous.results) {
    const next = byId.get(old.id);
    if (!next || Date.parse(next.date) !== Date.parse(old.date) || ["home","away","homeScore","awayScore"].some(k=>next[k]!==old[k]))
      throw new Error("Prior regular-season fixture was lost or changed: " + old.id);
  }
}

function assertResultsAndForm(cache, ledger, form) {
  if (ledger?.dataAsOf !== cache.generated || form?.dataAsOf !== cache.generated ||
      form.season !== cache.season || !form.clubs || typeof form.clubs !== "object")
    throw new Error("Results/form do not match the cache snapshot");
  const matches = verifiedRegularSeasonResults(ledger, cache.season, cache.standings);
  if (!matches) throw new Error("Regular-season results do not reconcile with the cache standings");
  const qualified = cache.standings.filter(s=>s.w+s.d+s.l>=5);
  if (Object.keys(form.clubs).length !== qualified.length)
    throw new Error("Form does not cover exactly the clubs with five matches played");
  for (const s of qualified) {
    const f = form.clubs[s.team];
    const last5 = matches.filter(m=>m.home===s.team||m.away===s.team)
      .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)||a.id.localeCompare(b.id)).slice(0,5).reverse()
      .map(m=>({id:m.id,date:m.date,result:m.homeScore===m.awayScore?"D":((m.home===s.team)===(m.homeScore>m.awayScore)?"W":"L")}));
    if (!f || ["w","d","l","pts"].some(k=>f[k]!==s[k]) || !isDeepStrictEqual(f.last5,last5))
      throw new Error("Form does not match verified fixtures for " + s.team);
  }
}

module.exports = { refreshRevision, refreshHash, assertAsaCoverage, assertPreservedResults, assertResultsAndForm, advancedCoverageFloors };
