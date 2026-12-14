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

const anungaId = "MLS-OBJ-0000EK";
const acceptedAnunga = {
  n:"Brian Anunga", t:"CIN", sportecId:anungaId, ids:{sportec:anungaId}, m:875,
  salarySource:"MLSPA", salaryAsOf:date, baseSalary:250000, guaranteedComp:262500,
};
const anungaRow = {firstName:"Tah",lastName:"Anunga",club:"FC Cincinnati",baseSalary:250000,guaranteedComp:262500};
const anungaGuide = players=>({ ...fixture().guide, players });
const anungaSnapshot = players=>({season:2026,salaryGuide:{asOf:date},players});

test("historical Anunga keeps his exact October compensation on first and second roster miss",()=>{
  const guide = anungaGuide([anungaRow]);
  const previous = anungaSnapshot([acceptedAnunga]);
  const ids = verifiedHistoricalSalaryIds(previous,guide,2026);
  assert.ok(ids.has(anungaId));
  const first = retainMissingPlayers([],previous.players,ids)[0];
  const next = anungaSnapshot([first]);
  assert.equal(applySalaryGuide(next,guide,{players:[]}).matched,1);
  assert.equal(first.guaranteedComp,262500);
  assert.equal(first.missingRuns,1);
  assert.equal(first.m,875);
  const second = retainMissingPlayers([],next.players,ids)[0];
  assert.equal(applySalaryGuide(anungaSnapshot([second]),guide,{players:[]}).matched,1);
  assert.equal(second.departed,true);
  assert.equal(second.missingRuns,2);
  assert.equal(second.guaranteedComp,262500);
});

test("official full-name match provenance survives future roster misses without a hard-coded alias",()=>{
  const id = "MLS-OBJ-EXAMPLE";
  const profile = {n:"A. Example",t:"CIN",sportecId:id,ids:{sportec:id},m:0};
  const guide = anungaGuide([{...anungaRow,firstName:"Ashley",lastName:"Example"}]);
  const snapshot = anungaSnapshot([profile]);
  const roster = {players:[{sportecId:id,clubAbbr:"CIN",firstName:"Ashley",lastName:"Example"}]};
  assert.equal(applySalaryGuide(snapshot,guide,roster).matched,1);
  assert.deepEqual(profile.salaryIdentity,{sportecId:id,club:"CIN",guideName:"ashley example"});
  const ids = verifiedHistoricalSalaryIds(snapshot,guide,2026);
  assert.ok(ids.has(id));
  const [missing] = retainMissingPlayers([],snapshot.players,ids);
  assert.equal(applySalaryGuide(anungaSnapshot([missing]),guide,{players:[]}).matched,1);
  assert.equal(missing.guaranteedComp,262500);
  assert.equal(missing.missingRuns,1);
});

test("historical alias refuses wrong club or ID, changed guide date or amounts, missing evidence, and collisions",()=>{
  const old = {...acceptedAnunga,missingRuns:1};
  const guide = anungaGuide([anungaRow]);
  const match = (player, g=guide, rows=[])=>applySalaryGuide(anungaSnapshot([{...player}]),g,{players:rows}).matched;
  assert.equal(match({...old,missingRuns:0}),0);
  assert.equal(match({...old,salarySource:null}),0);
  assert.equal(match({...old,sportecId:"MLS-OBJ-OTHER"}),0);
  assert.equal(match({...old,salaryIdentity:{sportecId:anungaId,club:"NSH",guideName:"tah anunga"}}),0);
  assert.equal(match({...old,salaryIdentity:{sportecId:"MLS-OBJ-OTHER",club:"CIN",guideName:"tah anunga"}}),0);
  assert.equal(match(old,{...guide,asOfDate:"October 10, 2026"}),0);
  assert.equal(match(old,anungaGuide([{...anungaRow,guaranteedComp:262501}])),0);
  assert.equal(match(old,anungaGuide([{...anungaRow,club:"Nashville SC"}])),0);
  assert.equal(match(old,anungaGuide([anungaRow,anungaRow])),0);
  assert.equal(match(old,guide,[{sportecId:anungaId,clubAbbr:"NSH"}]),0);
  const claimant = {n:"Tah Anunga",t:"CIN",sportecId:"MLS-OBJ-OTHER"};
  const collision = applySalaryGuide(anungaSnapshot([{...old},claimant]),guide,{players:[]});
  assert.deepEqual(collision,{matched:0,ambiguous:2,unknown:2,asOf:date});
});
