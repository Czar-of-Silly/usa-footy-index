const test = require("node:test");
const assert = require("node:assert/strict");
const { clubSeasonStats } = require("../src/data/club-season");
const { requireFeedSeason } = require("../src/data/feed-season");
const { espnFixtureIndex, parseMlsMatch, mergedMatchLog } = require("../src/data/mls-match-log");
const { reconcileMatchGoals, verifiedSeasonMinutes } = require("../src/data/match-evidence");
const { computeForm, matchRating } = require("../src/analytics/form.mjs");
const cache = require("../public/data/mls-cache.json");
const opta = require("../public/data/stats-cache.json");
const rosters = require("../public/data/rosters-cache.json");

test("club totals match the standings; players who move retain contributions at both clubs", async () => {
  const { clubSeasonRecord } = await import("../src/ui/club-season.mjs");
  const players = new Map(cache.players.map(p=>[p.sportecId,{name:p.n,team:p.t,departed:p.departed}]));
  const ledger = clubSeasonStats(opta,rosters,2026,2026);
  assert.deepEqual(cache.clubSeasonStats,ledger);
  const get = abbr=>clubSeasonRecord(abbr,2026,cache.standings,ledger,players);
  for (const s of cache.standings) assert.equal(get(s.team).totalGoals,s.gf);
  assert.equal(get("CLB").totalGoals,59);
  assert.equal(get("SEA").totalGoals,44);
  assert.equal(get("SEA").totalAssists,33);
  assert.deepEqual(get("STL").leaders.map(p=>[p.name,p.g]),[["Rafael Navarro",9],["Simon Becher",9]]);
  assert.ok(get("COL").former.some(p=>p.name==="Rafael Navarro"&&p.g===10));
  assert.equal(cache.players.find(p=>p.n==="Rafael Navarro").g,19);
  assert.equal(clubSeasonRecord("CLB",2025,cache.standings,ledger,players).totalAssists,null);
});

test("unknown club assists do not become zero or borrow team totals", async () => {
  const { clubSeasonRecord } = await import("../src/ui/club-season.mjs");
  const record={season:2026,clubs:{CLB:[{id:"1",g:2,a:null},{id:"2",g:2,a:0}]}};
  const display=clubSeasonRecord("CLB",2026,[{team:"CLB",gf:5}],record,new Map([["1",{name:"Former",team:"SEA"}],["2",{name:"Current",team:"CLB"}]]));
  assert.equal(display.totalGoals,5);
  assert.equal(display.totalAssists,null);
  assert.equal(display.leaders.length,2);
  assert.deepEqual(display.former.map(x=>x.name),["Former"]);
});

test("verified official logs have exact minutes and the club at the match", () => {
  const players = new Map(cache.players.map(p=>[p.n,p]));
  const messi=players.get("Leo Messi").matchLog.find(m=>m.opp==="RBNY"&&m.ha==="A");
  assert.equal(messi.mins,34);
  assert.equal(messi.club,"MIA");
  assert.equal(messi.source,"MLS");
  const navarro=players.get("Rafael Navarro");
  assert.deepEqual(Object.fromEntries(["COL","STL"].map(club=>[club,navarro.matchLog.filter(r=>r.club===club).reduce((s,m)=>s+m.g,0)])),{COL:10,STL:9});
  for(const [name,goals] of [["Johan Gómez",1],["Kye Rowles",1],["Anders Dreyer",15],["Cédric Bakambu",4]]){
    const p=players.get(name);
    assert.equal(p.matchLog.reduce((s,m)=>s+m.g,0),goals,name);
    assert.equal(p.matchGoalCoverage,null,name);
  }
  for (const p of cache.players) for (const m of p.matchLog) {
    if (m.mins===null) continue;
    assert.equal(m.source,"MLS",p.n);
    assert.ok(m.eventId&&m.matchId&&m.club,p.n);
  }
});

test("guessed minutes never qualify a player; absence does not award a time bonus", () => {
  for (const name of ["Issah Haruna","Christopher Rogers","Sebastian Nava","DeCarlo Guerra","Kellan LeBlanc","Noah Santos","Trevor Wright","Brooks Thompson"]) {
    const p=cache.players.find(x=>x.n===name);
    assert.ok(p&&p.departed,name);
    assert.equal(p.m,0,name);
    assert.equal(p.available,false,name);
  }
  assert.deepEqual(verifiedSeasonMinutes(null,undefined),{m:0,minutesSource:null});
  assert.deepEqual(verifiedSeasonMinutes(3049,2664),{m:3049,minutesSource:"ASA"});
  assert.deepEqual(verifiedSeasonMinutes(null,2664),{m:2664,minutesSource:"MLS"});
  const row={g:0,ha:"H",hs:1,as:0,mins:null};
  assert.equal(matchRating(row,"Goalkeeper"),55);
  assert.equal(computeForm([row,{...row,mins:90}],"Goalkeeper").mins,null);
});

test("MLS fixture join fails closed for wrong scope, unused subs, identities and competing scores", () => {
  const season=requireFeedSeason(), date="2026-10-24T21:30:00Z",id="MLS-OBJ-000396", team="MLS-CLU-000008";
  const events=[{id:"761891",date,competitions:[{competitors:[{homeAway:"home",score:"2",team:{abbreviation:"RBNY"}},{homeAway:"away",score:"0",team:{abbreviation:"MIA"}}]}]}];
  const fx=espnFixtureIndex(events,new Set(["761891"]),x=>x);
  const teams=new Map([[team,"MIA"]]);
  const raw={match_id:"MLS-MAT-0009NU", planned_kick_off:date, season:2026,season_id:season.providers.opta.seasonId,
    competition_id:"MLS-COM-000001",scope:"match",match_status:"finalWhistle",data_status:"postmatch",result:"2:0",
    player_statistics:{player_id:id,match_id:"MLS-MAT-0009NU",team_id:team,normalized_player_minutes:34,goals:0,assists:0}};
  const row=parseMlsMatch(raw,id,season,teams,fx);
  assert.equal(row.mins,34);
  assert.equal(row.opp,"RBNY");
  assert.equal(parseMlsMatch({...raw,result:"2:1"},id,season,teams,fx),null);
  assert.equal(parseMlsMatch({...raw,season_id:"MLS-SEA-0001K8"},id,season,teams,fx),null);
  assert.equal(parseMlsMatch({...raw,player_statistics:{...raw.player_statistics,normalized_player_minutes:0}},id,season,teams,fx),null);
  assert.equal(parseMlsMatch(raw,"MLS-OBJ-000397",season,teams,fx),null);
  assert.deepEqual(mergedMatchLog([row],[{...row,mins:30}]),[row]);
  assert.equal(mergedMatchLog([], [{...row,mins:30}])[0].mins,null);
  assert.deepEqual(reconcileMatchGoals([{g:2}],1,1),{status:"conflict",observed:2,expected:1});
  assert.equal(reconcileMatchGoals([{g:0}],1,2),null);
});
