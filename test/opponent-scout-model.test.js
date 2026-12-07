const test = require("node:test");
const assert = require("node:assert/strict");
const { verifiedRegularSeasonResults } = require("../src/data/regular-season-results.js");

const season=2026;
const ledger=require("../public/data/regular-season-results-2026.json");
const { standings }=require("../public/data/mls-cache-2026.json");
const results=verifiedRegularSeasonResults(ledger,season,standings);
const api=import("../src/analytics/opponent-scout.mjs");
const fixture={id:"1000",home:"NE",away:"CLT",date:"2026-12-12T23:30Z",status:"Scheduled"};
const now=Date.parse("2026-12-11T12:00Z");

test("postseason Scout reports verified regular-season form but no playoff lean",async()=>{
  const { opponentScout }=await api;
  const out=opponentScout({fixture,results,season,competition:"playoffs",now});
  assert.deepEqual(out,{
    home:{matches:5,goalsFor:7,goalsAgainst:6,points:9},
    away:{matches:5,goalsFor:15,goalsAgainst:8,points:8},
    lean:null,reason:"playoffs",
  });
  assert.equal(Object.keys(out).some(k=>/probab|odds|score/i.test(k)),false);
});

test("fails closed for unsupported, unconfirmed, started, stale, and malformed inputs",async()=>{
  const { opponentScout }=await api;
  for(const bad of [
    {...fixture,status:"Postponed"},
    {...fixture,status:"TBD"},
    {...fixture,inProgress:true},
    {...fixture,completed:true},
    {...fixture,date:"2026-12-10T20:00Z"},
    {...fixture,away:fixture.home},
  ]) assert.equal(opponentScout({fixture:bad,results,season,now}).reason,"not-upcoming");
  assert.equal(opponentScout({fixture,results,season:2027,now}).reason,"insufficient");
  assert.equal(opponentScout({fixture,results:results.slice(0,2),season,now}).reason,"insufficient");
  assert.equal(opponentScout({fixture,results:[...results,{...results[0],homeScore:null}],season,now}).home.matches,0);
});

test("prior-only scout excludes finals with future and nearby kickoff timestamps",async()=>{
  const { opponentScout }=await api;
  const base=opponentScout({fixture,results,season,now});
  const additions=[
    {...fixture,id:"900000",date:"2026-12-11T10:00:00Z",homeScore:92,awayScore:3},
    {...fixture,id:"900001",date:"2026-12-11T13:00:00Z",homeScore:1,awayScore:29},
    {...fixture,id:"900002",date:"2026-12-12T23:30:00Z",homeScore:0,awayScore:64},
  ];
  assert.deepEqual(opponentScout({fixture,results:[...results,...additions],season,now}),base);
  assert.ok(["home","even","away"].includes(base.lean));
  assert.notEqual(opponentScout({fixture,results:[...results,{...additions[0],date:"2026-12-10T12:00:00Z"}],season,now}).home.goalsFor,base.home.goalsFor);
});

test("verified season replay produces finite lower-is-better scores against a naive baseline",async()=>{
  const { backtestOpponentScout }=await api;
  assert.equal(results.length,510);
  const result=backtestOpponentScout(results);
  assert.ok(result.scored>=300&&result.scored<result.fixtures);
  assert.ok(result.model.logLoss>0&&result.model.logLoss<result.baseline.logLoss);
  assert.ok(result.model.brier>0&&result.model.brier<result.baseline.brier);
  assert.deepEqual(backtestOpponentScout([...results].reverse()),result);
});
