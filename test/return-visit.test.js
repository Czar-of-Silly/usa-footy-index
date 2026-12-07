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

test("the bounded verified home ledger supplies a new club final but not older history", () => {
  const {homeRegularSeasonFeed}=require("../src/data/home-fixtures.mjs");
  const ledger=require("../public/data/regular-season-results-2026.json");
  const {standings}=require("../public/data/mls-cache-2026.json");
  const finalTime=Date.parse("2026-11-08T01:00Z");
  const finalFeed=homeRegularSeasonFeed({matches:[],ledger,standings,season:2026,club:"TOR",now:finalTime});
  const last=finalFeed.clubLatest[0];
  assert.equal(last.homeScore,4);
  const visitTime=Date.parse(last.date)+1000;
  const realPending={...last,phase:"regular",completed:false,inProgress:true,homeScore:1,awayScore:0};
  const beforeFeed=homeRegularSeasonFeed({matches:[realPending],ledger:null,standings,season:2026,club:"TOR",now:visitTime});
  const old=snapshot({club:"TOR",now:visitTime,generated:"2026-11-06T12:00Z",matches:beforeFeed.visitMatches});
  const current=snapshot({club:"TOR",now:finalTime,generated:"2026-11-08T00:50Z",matches:finalFeed.visitMatches});
  assert.deepEqual(changesSinceVisit(old,current,finalTime).map(r=>[r.feed,r.type,r.id,r.homeScore,r.awayScore]),
    [["regular","result",last.id,4,1]]);
  const afterGame=snapshot({club:"TOR",now:finalTime,generated:"2026-11-08T00:50Z",matches:[]});
  assert.deepEqual(changesSinceVisit(afterGame,current,finalTime),[]);
});

test("My Club selects the biggest comparable mover whether the grade rises or falls", () => {
  const {clubGradeMover}=require("../src/data/return-visit.mjs");
  const b=(overall, extra={})=>player(overall,{name:"Player B",ids:{asa:"b"},...extra});
  const previous=snapshot({generated:initial,now:oldNow,players:[player(76),b(90)]});
  const current=snapshot({players:[player(80),b(84)]});
  assert.deepEqual(clubGradeMover(previous,current,now),{name:"Player B",old:90,grade:84,delta:-6});
  assert.equal(clubGradeMover(previous,{...current,season:2027},now),null);
  assert.equal(clubGradeMover(previous,{...current,generated:initial},now),null);
  assert.equal(clubGradeMover(previous,{...current,club:"NE"},now),null);
  assert.equal(clubGradeMover(previous,snapshot({players:[b(84,{rosterConfirmed:false})]}),now),null);
});

test("My Club takes both finals and future confirmed fixtures from the canonical index", () => {
  const {clubVisitFixtures}=require("../src/data/return-visit.mjs");
  const a={...known,completed:true,homeScore:1,awayScore:1,competition:"playoffs",homePens:4,awayPens:3};
  const b={...next,competition:"regular-season"};
  const filtered=clubVisitFixtures({finals:[a,{...a,date:b.date}],upcoming:[b,{...unchanged,status:"Postponed"},{...unchanged,home:"ATL"}]},"CLB",now);
  assert.deepEqual(filtered,{last:{game:a,phase:"playoff"},next:{game:b,phase:"regular-season"}});
  assert.deepEqual(clubVisitFixtures({finals:[a],upcoming:[b]},"TOR",now),{last:null,next:null});
});

test("fan lineup route is public and share params do not become the edge canonical", async () => {
  const {sectionForPath} = await import("../src/routing/routes.mjs");
  const {metaFor} = await import("../functions/[[path]].js");
  assert.equal(sectionForPath("/build-your-xi"),"xi");
  const r=metaFor("/build-your-xi",{},"?xi=fan-selection&formation=4-3-3");
  assert.equal(r.status,200);
  assert.match(r.meta.title,/Build Your XI/);
  assert.doesNotMatch(r.meta.url,/xi=|formation=/);
});

test("weekly club debates are public routes but fan picks never enter the edge canonical", async () => {
  const {sectionForPath}=await import("../src/routing/routes.mjs");
  const {metaFor}=await import("../functions/[[path]].js");
  assert.equal(sectionForPath("/club-debate"),"debate");
  const r=metaFor("/club-debate",{},"?club=CLB&week=2026-12-07&pick=test");
  assert.equal(r.status,200);
  assert.match(r.meta.title,/Club Debate of the Week/);
  assert.doesNotMatch(r.meta.url,/club=|week=|pick=/);
});
