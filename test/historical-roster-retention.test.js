const assert = require("node:assert/strict");
const test = require("node:test");
const {retainMissingPlayers} = require("../src/data/current-scoring.js");
const {applySalaryGuide,verifiedHistoricalSalaryIds} = require("../src/data/salary-identity.js");

const date = "2026-10-09";
const realRows = [
  {id:"MLS-OBJ-00014Z", firstName:"Reese", lastName:"Miller", t:"HOU", club:"Houston Dynamo", b:88025, gc:98962},
  {id:"MLS-OBJ-000179", firstName:"Isaiah", lastName:"LeFlore", t:"NSH", club:"Nashville SC", b:88025, gc:88025},
];
function fixture() {
  const players = realRows.map(({id,firstName,lastName,t,b,gc})=>({
    sportecId:id,ids:{sportec:id},n:firstName+" "+lastName,t,m:0,matchLog:[],
    salarySource:"MLSPA",salaryAsOf:date,salary:gc,baseSalary:b,guaranteedComp:gc,
  }));
  const previous = {season:2026,salaryGuide:{asOf:date},players};
  const guide = {sourceUrl:"https://www.mlsplayers.org/salary-guide",asOfDate:"October 9, 2026",
    players:realRows.map(({firstName,lastName,club,b,gc})=>({firstName,lastName,club,baseSalary:b,guaranteedComp:gc}))};
  return {previous,guide};
}
test("same-date historical Miller and LeFlore retain stable profiles after missing, never as a current roster",()=>{
  const {previous,guide} = fixture();
  const evidence = verifiedHistoricalSalaryIds(previous,guide,2026);
  assert.deepEqual([...evidence],realRows.map(r=>r.id));
  const firstMiss = retainMissingPlayers([],previous.players,evidence);
  assert.ok(firstMiss.every(p=>p.missingRuns===1 && !p.departed));
  const currentRoster = firstMiss.filter(p=>!p.missingRuns && !p.departed);
  assert.deepEqual(currentRoster,[]);
  const secondMiss = retainMissingPlayers([],firstMiss,evidence);
  assert.ok(secondMiss.every(p=>p.missingRuns===2 && p.departed));
  const next = {season:2026,players:secondMiss};
  assert.equal(applySalaryGuide(next,guide,{players:[]}).matched,2);
  assert.deepEqual(next.players.map(p=>p.guaranteedComp),realRows.map(r=>r.gc));
  // An actual returning identity from the official roster always wins.
  assert.equal(retainMissingPlayers([{n:"Reese J. Miller",sportecId:realRows[0].id}],firstMiss,evidence).length,1);
});
test("a missing or cross-season guide, ambiguous full name, or unsupported amounts don't retain an unverified first-miss zero",()=>{
  const {previous,guide} = fixture();
  const check = (next,source,season)=>retainMissingPlayers([],next.players,verifiedHistoricalSalaryIds(next,source,season));
  assert.deepEqual(check(previous,null,2026),[]);
  assert.deepEqual(check(previous,guide,"2027-sprint"),[]);
  assert.deepEqual(check(previous,{...guide,asOfDate:"October 8, 2026"},2026),[]);
  assert.deepEqual(check(previous,{...guide,players:[{...guide.players[0],lastName:"Different"},{...guide.players[1],club:"LAFC"}]},2026),[]);
  assert.equal(check(previous,{...guide,players:[...guide.players,guide.players[0]]},2026).length,1);
  assert.equal(check(previous,{...guide,players:[{...guide.players[0],guaranteedComp:99999},guide.players[1]]},2026).length,1);
  assert.equal(check({...previous,players:[{...previous.players[0],ids:{sportec:"MLS-OBJ-OTHER"}},previous.players[1]]},guide,2026).length,1);
  assert.equal(check({...previous,players:[{...previous.players[0],salarySource:null},previous.players[1]]},guide,2026).length,1);
});
