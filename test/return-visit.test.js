const test = require("node:test");
const assert = require("node:assert/strict");
const { visitScope, visitSnapshot, changesSinceVisit } = require("../src/data/return-visit.mjs");
const oldNow = Date.parse("2026-12-04T12:00Z");
const now = Date.parse("2026-12-06T12:00Z");
const active = "2026-12-06T11:00Z";
const initial = "2026-12-04T10:00Z";
const game = (id,date,other={}) => ({id,date,status:"Scheduled",home:"CLB",away:"NE",...other});
const known = game(1,"2026-12-05T20:00Z");
const unchanged = game(2,"2026-12-06T19:00Z");
const next = game(3,"2026-12-07T20:00Z");
const player = (overall,extra={}) => ({name:"Player A",ids:{asa:"fixture"},team:"CLB",rated:true,mins:600,overall,...extra});
const snapshot = o => visitSnapshot({season:2026, club:"CLB", now, generated:active, matches:[],playoffs:[],players:[player(80)],...o});

test("first, unchanged, archive and club-switch visits show no headlines", () => {
  const current = snapshot({});
  assert.deepEqual(changesSinceVisit(null,current,now),[]);
  assert.deepEqual(changesSinceVisit(current,current,now),[]);
  assert.deepEqual(changesSinceVisit(snapshot({season:2025}),current,now),[]);
  assert.deepEqual(changesSinceVisit(snapshot({club:"NE"}),current,now),[]);
  assert.notEqual(visitScope(2026,"CLB"),visitScope(2026,null));
});
test("shows a new verified playoff result, a real new kickoff and a grade gain", () => {
  const previous = snapshot({now:oldNow,generated:initial,playoffs:[known],matches:[unchanged],players:[player(76)]});
  const current = snapshot({playoffs:[{...known,completed:true,status:"Full Time",homeScore:2,awayScore:1}],matches:[unchanged,next]});
  const changes = changesSinceVisit(previous,current,now);
  assert.deepEqual(changes.map(x=>x.type),["result","kickoff","grade"]);
  assert.equal(changes[0].feed,"playoffs");
  assert.equal(changes[1].id,"3");
  assert.deepEqual(changes[2],{type:"grade",name:"Player A",grade:80,old:76});
});
test("rescheduled kickoff is real; cancellations, bogus scores and stale imports are not", () => {
  const previous = snapshot({now:oldNow,matches:[known,unchanged],playoffs:null});
  const current = snapshot({matches:[
    {...known,completed:true,homeScore:"",awayScore:0},
    {...unchanged,date:"2026-12-07T20:00Z"},game(4,"2026-12-07T10:00Z",{status:"Postponed"}),
    game(5,"2026-12-03T10:00Z",{completed:true,homeScore:3,awayScore:0}),
  ],playoffs:[next],players:[player(96)]});
  assert.deepEqual(changesSinceVisit(previous,current,now).map(r=>[r.type,r.id]),[["kickoff","2"]]);
});
test("withholds small jumps, provisional grades, other clubs and unmatched identities", () => {
  const previous = snapshot({generated:initial,players:[player(76)]});
  for(const p of [player(78),player(90,{mins:449}),player(90,{team:"ATL"}),player(90,{ids:{}})]) {
    assert.deepEqual(changesSinceVisit(previous,snapshot({players:[p]}),now),[]);
  }
  assert.equal(snapshot({generated:"broken"}),null);
});
