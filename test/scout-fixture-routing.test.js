const test=require("node:test");
const assert=require("node:assert/strict");
const playoffFile=require("./fixtures/playoffs-2026-before-conference-finals.json");
const regular=require("../public/data/regular-season-results-2026.json");
const {standings}=require("../public/data/mls-cache-2026.json");
const now=Date.parse("2026-12-07T19:00Z");
const scope={ledger:regular,standings,season:2026,now};

test("real postseason fixture links open exact confirmed games without inventing a Crew game",async()=>{
  const r=await import("../src/data/scout-fixtures.mjs");
  const index=r.scoutFixtureIndex({...scope,playoffs:playoffFile.games,matches:[]});
  assert.equal(index.results.length,510);
  assert.deepEqual(index.upcoming.map(f=>[f.home,f.away]),[["NE","CLT"],["VAN","STL"]]);
  assert.equal(r.scoutFixtureFor(index,null,"CLB"),null);
  assert.equal(r.scoutFixtureFor(index,null,"STL").away,"STL");
  const eastern=index.upcoming[0];
  assert.equal(eastern.advancePick,true);
  assert.equal(r.scoutFixtureFor(index,r.readScoutRequest(new URL(r.scoutFixturePath(eastern),"https://usfootyindex.com").search),"STL").id,eastern.id);
  assert.equal(r.scoutFixtureFor(index,{id:eastern.id,competition:"regular-season"}),null);
  assert.equal(r.scoutFixtureFor(index,r.readScoutRequest("?fixture=401938766&fixture=1&competition=playoffs")),null);
});

test("unconfirmed schedule, contradictory events and unsupported playoff years never become picks",async()=>{
  const r=await import("../src/data/scout-fixtures.mjs");
  const good=playoffFile.games.find(f=>f.id==="401938766");
  const index=r.scoutFixtureIndex({...scope,matches:[],playoffs:[good,{...good,away:"VAN"},{...good,id:"99",status:"TBD"},
    {...good,id:"98",away:"TBD"},{...good,id:"97",status:"Postponed"}]});
  assert.deepEqual(index.upcoming,[]);
  assert.deepEqual(index.scheduled,[]);
  assert.equal(r.scoutFixtureIndex({...scope,season:2024,playoffs:playoffFile.games}).results,null);
});

test("only exact verified result evidence settles historical fixtures",async()=>{
  const r=await import("../src/data/scout-fixtures.mjs");
  const bad={id:"123456",home:"CLB",away:"VAN",date:"2026-12-05T20:00Z",round:"finals",completed:true,homeScore:1,awayScore:1,homePens:5,awayPens:4,winner:"VAN"};
  const verified={...bad,id:"123457",winner:"CLB"};
  const index=r.scoutFixtureIndex({...scope,playoffs:[bad,verified],matches:[]});
  assert.equal(index.finals.length,511);
  assert.equal(r.scoutFixtureFor(index,{id:bad.id,competition:"playoffs"}),null);
  assert.equal(r.scoutFixtureFor(index,{id:verified.id,competition:"playoffs"}).winner,"CLB");
});

test("player battle uses current, sufficiently observed players and never predicts a lineup",async()=>{
  const r=await import("../src/data/scout-fixtures.mjs");
  const fixture=playoffFile.games.find(f=>f.id==="401938766");
  const a={name:"Measured scorer",team:"NE",position:"offense",mins:890,rosterConfirmed:true,recordedGoals:12};
  const d={name:"Measured defender",team:"CLT",position:"defense",mins:1000,rosterConfirmed:true,clearances:55};
  assert.deepEqual(r.scoutBattle([a,d,{...a,name:"Departed",departed:true,recordedGoals:40},{...d,name:"Unconfirmed",rosterConfirmed:false,clearances:90}],fixture,"NE",now),
    {first:{name:a.name,label:"12 regular-season goals"},second:{name:d.name,label:"55 regular-season clearances"}});
  assert.equal(r.scoutBattle([a,d],fixture,"NE",Date.parse(fixture.date)),null);
});
