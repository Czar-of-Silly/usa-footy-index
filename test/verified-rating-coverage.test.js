const {test}=require("node:test");
const assert=require("node:assert/strict");
const {optaGradeStint,optaGradeFields,seasonOptaRow}=require("../src/data/opta-season-stats.js");
const {parseDefense}=require("../src/data/espn-season-defense.js");
const E=require("./_engine").load();
const season={competition_id:"MLS-COM-000001",season_id:"season",season:2026,player_id:"athlete"};
const stint=(team_id,values)=>({...season,team_id,...values});
const cache=stints=>({meta:{...season,gradeStints:1},players:{athlete:stints[0]},scoringStints:{athlete:stints}});

test("two verified clubs sum counting stats, roll up observed rates, and withhold non-additive model scores",()=>{
  const one=stint("A",{normalized_player_minutes:80,xG:1.5,chances:4,maximum_speed:30,adv_passing_performance:1,
    passes_successful_sum:5,passes_sum:10,goalkeeper_saves:0});
  const two=stint("B",{normalized_player_minutes:100,xG:0.5,chances:3,maximum_speed:31,
    passes_successful_sum:20,passes_sum:20,goalkeeper_saves:0});
  const row=seasonOptaRow(cache([one,one,two]),2026,"athlete");
  assert.equal(row.normalized_player_minutes,180);
  assert.equal(row.maximum_speed,31);
  assert.equal(row.xG,2);
  assert.equal(row.chances,7);
  assert.equal(row.adv_passing_performance,null);
  assert.equal(optaGradeFields(row).mlsPassesPct,100*25/30);
  assert.equal(optaGradeFields(row).sv,0);
  assert.equal(optaGradeFields(row).cs,null);
  assert.ok(!Object.hasOwn(optaGradeStint({...row,goals:0}),"goals"));
});

test("old first-club exports, conflicting duplicate stints and wrong seasons can't become season totals",()=>{
  const a=stint("A",{normalized_player_minutes:80,xG:1.5}),b=stint("B",{normalized_player_minutes:100,xG:4.5});
  const old=cache([a,b]);delete old.meta.gradeStints;
  assert.equal(seasonOptaRow(old,2026,"athlete"),null);
  assert.equal(seasonOptaRow(cache([a,{...a,xG:3},b]),2026,"athlete"),null);
  assert.equal(seasonOptaRow(cache([a,{...b,season:2025}]),2026,"athlete"),null);
  assert.equal(optaGradeFields(seasonOptaRow(cache([a,{...b,xG:null}]),2026,"athlete")).oxg,null);
  assert.equal(seasonOptaRow(cache([a,{...b,normalized_player_minutes:0,xG:0}]),2026,"athlete").xG,1.5);
});

test("ESPN defense only joins verified athlete, season and competition stage, with measured zeros retained",()=>{
  const url="http://sports.core.api.espn.com/v2/sports/soccer/leagues/usa.1/seasons/2026";
  const payload={season:{$ref:url},seasonType:{$ref:url+"/types/1"},athlete:{$ref:url+"/athletes/886"},
    splits:{categories:[{name:"defensive",stats:[{name:"totalTackles",value:0},{name:"interceptions",value:2}]}]}};
  assert.deepEqual(parseDefense(payload,2026,1,"886"),{tackles:0,tacklesWon:null,interceptions:2,blockedShots:null});
  assert.equal(parseDefense(payload,2026,1,"887"),null);
  assert.equal(parseDefense(payload,2025,1,"886"),null);
  assert.equal(parseDefense(payload,2026,2,"886"),null);
});

test("grading distinguishes no observation from zero, uses observed completion, and drops unknown Goals Added",()=>{
  const row=(over={})=>({n:"P",t:"A",m:900,p:"DF",gradeCoverageVersion:1,optaPassPct:92.4,oxg:null,gs:0,gp:null,...over});
  const [unknown,zero]=[row(),row({oxg:0,asaPassPct:0})].map(r=>E.validatePlayer(r)).map(E.preparePlayerForGrading);
  assert.equal(unknown.pc,92.4);
  assert.equal(unknown.oxg90,null);
  assert.equal(unknown.tga,null);
  assert.equal(zero.pc,0);
  assert.equal(zero.oxg90,0);
});

test("a verified zero keeper efficiency remains eligible; no shot-stopping means no Overall",()=>{
  const raws=[0,1,2,null].map((gkEfficiency,i)=>({n:"GK"+i,t:"T",m:900,p:"GK",gradeCoverageVersion:1,gkEfficiency,asaPassPct:75,
    matchLogCoverage:{expected:10},keeperCounts:{saves:i===3?null:19,cleanSheets:i===3?null:0,goalsConceded:i===3?null:22}}));
  const grades=E.computeGrades(raws.map(E.validatePlayer).map(E.preparePlayerForGrading));
  assert.equal(grades.p0.gkBasis,"advanced");
  assert.equal(grades.p3.gkBasis,"reduced");
  assert.equal(grades.p3.overall,null);
  assert.equal(grades.p3.attack,null);
  assert.ok(Number.isFinite(grades.p3.passing));
});
