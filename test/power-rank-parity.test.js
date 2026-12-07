const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildPowerRankings, POWER_RANK_METHOD, powerFormClubs, comparablePowerSnapshots } = require("../src/analytics/power-rank.mjs");
const { computeGrades } = require("../src/grading/engine.mjs");
const { preparePlayerForGrading, validatePlayer } = require("../src/grading/prepare-player.mjs");

function standing(team, conf, pts) {
  return { team, name: team, conf, w: 5, d: 5, l: 5, pts, gf: 20, ga: 20 };
}
function recent(s, result) {
  return { ...s, last5: Array.from({length: 5}, (_, i) => ({ id: i, result })) };
}
test("verified form is used once league-wide; missing form is not a made-up neutral score", () => {
  const standings = [standing("CLB", "East", 36), standing("VAN", "West", 50), standing("POR", "West", 30)];
  const teams = standings.map(s=>({abbr:s.team, overall:70, count:2}));
  teams.push({abbr:"ABSENT", overall:99, count:2});
  const formData = {season:2026, clubs:{CLB:recent(standings[0],"W"), VAN:recent(standings[1],"L"), POR:recent({...standings[2],pts:99},"W")}};
  const actual = buildPowerRankings(teams, standings, {formData, season:2026});
  assert.deepEqual(actual.map(r=>[r.abbr,r.powerRank,r.power,r.powerReduced]), [["CLB",1,77,false],["VAN",2,71,false],["POR",3,64,true]]);
  assert.deepEqual(actual.filter(r=>r.conf==="West").map(r=>r.powerRank), [2,3], "view filtering keeps original rank");
  assert.equal(buildPowerRankings(teams, standings, {formData,season:2025})[0].powerReduced,true, "form cannot cross seasons");
});
test("rank ties are deterministic independent of row order, and unrounded score breaks displayed ties", () => {
  const standings = [standing("BBB", "East", 30), standing("AAA", "West", 30), standing("CCC", "West", 30)];
  const teams = [{abbr:"BBB",overall:71,count:2},{abbr:"AAA",overall:71,count:2},{abbr:"CCC",overall:71.5,count:2}];
  const ranks = s => buildPowerRankings(teams, s).map(r => [r.abbr,r.power,r.powerRank]);
  assert.deepEqual(ranks(standings), [["CCC",89,1],["AAA",89,2],["BBB",89,3]]);
  assert.deepEqual(ranks([...standings].reverse()), ranks(standings));
  teams[2].overall=71;
  assert.deepEqual(ranks(standings), [["AAA",89,1],["BBB",89,2],["CCC",89,3]]);
});
test("legacy or differently covered snapshots cannot generate like-for-like movement", () => {
  const rows = [{abbr:"CLB",powerReduced:false},{abbr:"VAN",powerReduced:true}];
  assert.equal(powerFormClubs(rows),"CLB");
  const matching = {powerMethod:POWER_RANK_METHOD,powerFormClubs:"CLB",power:{CLB:2}};
  assert.deepEqual(comparablePowerSnapshots([
    {power:{CLB:3}},
    {powerMethod:POWER_RANK_METHOD,powerFormClubs:"VAN",power:{CLB:4}},
    matching
  ],rows),[matching]);
});
test("snapshot entry point agrees with browser league rankings on the published data", () => {
  const root = path.join(__dirname,"..");
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),"usfi-power-"));
  const read = n => JSON.parse(fs.readFileSync(path.join(root,"public","data",n),"utf8"));
  try {
    const cache = read("mls-cache.json"), index = `team-form-${cache.season}.json`;
    const formData = read(index);
    fs.mkdirSync(path.join(cwd,"public","data"),{recursive:true});
    fs.writeFileSync(path.join(cwd,"public","data","mls-cache.json"),JSON.stringify(cache));
    fs.writeFileSync(path.join(cwd,"public","data",index),JSON.stringify(formData));
    execFileSync(process.execPath,[path.join(root,"snapshot-rankings.js")],{cwd});
    const archive = JSON.parse(fs.readFileSync(path.join(cwd,"public","data","rank-history.json"),"utf8"));
    const published = archive.at(-1);
    const sourceRows = cache.players.filter(r=>r?.n && r.t && typeof r.n==="string");
    const prepared = sourceRows.map(r=>validatePlayer(r)).map(preparePlayerForGrading);
    const grades = computeGrades(prepared.filter(p=>(p.raw.m||0)>=1));
    const teams = cache.standings.map(s=>{
      const roster = prepared.filter((r,i)=>r.raw.t===s.team && !r.raw.departed && !sourceRows[i].missingRuns && r.raw.m>0 && Number.isFinite(grades[r.id]?.overall));
      return {abbr:s.team,count:roster.length,overall:roster.length?Math.round(roster.reduce((total,r)=>total+r.raw.m*grades[r.id].overall,0)/roster.reduce((total,r)=>total+r.raw.m,0)):null};
    });
    const browser = buildPowerRankings(teams,cache.standings,{formData,season:cache.season});
    assert.deepEqual(published.power,Object.fromEntries(browser.map(r=>[r.abbr,r.powerRank])));
    assert.equal(published.powerMethod,POWER_RANK_METHOD);
    assert.equal(published.powerFormClubs,powerFormClubs(browser));
    if (cache.coverageRevisionAt==="2026-12-06T20:33:09.927Z") assert.equal(published.power.CLB,3);
  } finally {
    fs.rmSync(cwd,{recursive:true,force:true});
  }
});
