const assert = require("node:assert/strict");
const test = require("node:test");
const { applySalaryGuide, validatedGuideDate } = require("../src/data/salary-identity.js");

const sourceUrl = "https://www.mlsplayers.org/salary-guide";
const generateGuide = (players, meta = {}) => ({
  sourceUrl, asOfDate: "October 9, 2026", generated: "2026-12-06T02:08:00Z", players, ...meta,
});
const item = (firstName,lastName,guaranteedComp,baseSalary = guaranteedComp,club = "St. Louis City SC") =>
  ({firstName,lastName,club,guaranteedComp,baseSalary});
const player = (n, sportecId, extra={}) => ({
  n,t:"STL",sportecId,ids:{sportec:sportecId},salary:743919,guaranteedComp:743919,baseSalary:645500,isDP:true,...extra,
});
const mbacke = () => player("Mbacke Fall","MLS-OBJ-000AIQ");
const fallou = () => player("Fallou Fall","MLS-OBJ-000BW5");
const roster = {players:[
  {sportecId:"MLS-OBJ-000AIQ",clubAbbr:"STL",firstName:"Mbacke",lastName:"Fall",displayName:"Mbacke Fall"},
  {sportecId:"MLS-OBJ-000BW5",clubAbbr:"STL",firstName:"Fallou",lastName:"Fall",displayName:"Fallou Fall"},
]};
const guide = generateGuide([item("Fallou","Fall",743919,645500),item("Mamadou","Mbacke",496350,435000)]);

test("two defenders sharing a last name in the same club receive their own salaries, independent of input order", () => {
  for (const players of [[mbacke(),fallou()],[fallou(),mbacke()]]) {
    const cache = {season:2026,players};
    assert.deepEqual(applySalaryGuide(cache,guide,roster),{matched:2,ambiguous:0,unknown:0,asOf:"2026-10-09"});
    const p = players.find(p=>p.n==="Mbacke Fall");
    assert.equal(p.guaranteedComp,496350);
    assert.equal(p.baseSalary,435000);
    assert.equal(p.salaryAsOf,"2026-10-09");
    assert.equal(p.salarySource,"MLSPA");
    assert.equal(players.find(p=>p.n==="Fallou Fall").guaranteedComp,743919);
    assert.equal(p.isDP,true);
  }
});

test("surname-only guesses do not supply salary, and a stale salary cannot leak through the display fallback", () => {
  const p = mbacke();
  const c = {season:2026,players:[p]};
  const result = applySalaryGuide(c,generateGuide([item("Fallou","Fall",743919)]),roster);
  assert.equal(result.matched,0);
  assert.equal(p.salary,0);
  assert.equal(Object.hasOwn(p,"guaranteedComp"),false);
  assert.equal(Object.hasOwn(p,"baseSalary"),false);
  assert.equal(p.isDP,true);
});

test("same-club full names normalize accents and numeric HTML apostrophes; wrong club stays unmatched", () => {
  const a = player("Áiden O’Neill","one",{t:"NYC"});
  const b = player("Aiden O'Neill","two");
  const res = applySalaryGuide({season:2026,players:[a,b]},generateGuide([
    item("Aiden","O&#x27;Neill",100,90,"New York City FC"),
  ]),{players:[]});
  assert.equal(res.matched,1);
  assert.equal(a.guaranteedComp,100);
  assert.equal(b.salary,0);
});

test("conflicting same-club guide rows, duplicate claims, and cross-club reused identities are withheld", () => {
  const duplicatedName = generateGuide([item("Fallou","Fall",743919),item("Fallou","Fall",888888)]);
  const cache = {season:2026,players:[fallou()]};
  assert.equal(applySalaryGuide(cache,duplicatedName,roster).ambiguous,1);
  assert.equal(cache.players[0].salary,0);
  const duplicateClaims = {season:2026,players:[fallou(),player("Fallou Fall","another")]};
  assert.equal(applySalaryGuide(duplicateClaims,guide,roster).ambiguous,2);
  const duplicateId = {season:2026,players:[fallou(),player("Someone Else","MLS-OBJ-000BW5",{t:"NYC"})]};
  assert.equal(applySalaryGuide(duplicateId,guide,roster).matched,0);
  assert.equal(applySalaryGuide({season:2026,players:[mbacke()]},guide,{players:[
    {...roster.players[0],clubAbbr:"NYC"},
  ]}).matched,0);
});

test("uses only dated MLSPA salary guide data for the requested season", () => {
  assert.equal(validatedGuideDate(guide,2026),"2026-10-09");
  assert.equal(validatedGuideDate({...guide,asOfDate:"October 32, 2026"},2026),null);
  assert.equal(validatedGuideDate({...guide,asOfDate:"October 9, 2025"},2026),null);
  assert.equal(validatedGuideDate({...guide,sourceUrl:"https://example.com"},2026),null);
  const c = {season:2026,players:[fallou()]};
  assert.equal(applySalaryGuide(c,{...guide,asOfDate:null},roster).asOf,null);
  assert.equal(c.players[0].salary,0);
  assert.equal(c.salaryGuide,null);
});
