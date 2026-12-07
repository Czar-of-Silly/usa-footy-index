const test = require("node:test");
const assert = require("node:assert/strict");
const { currentShots, SHOT_SOURCES, validShotEvidence } = require("../src/data/current-shots");
const { MLS_REGULAR_SEASON } = require("../src/data/current-scoring");
const year = 2026, id = "MLS-OBJ-000ABC", seasonId = "MLS-SEA-0001KA";
const identity = { player_id:id, competition_id:MLS_REGULAR_SEASON, season_id:seasonId, season:year };
const stint = (team,sh,so) => ({ ...identity, team_id:team, shots_at_goal_sum:sh, shots_on_target:so });
const cache = (...stints) => ({ meta:identity, scoringStints:{[id]:stints} });
const m = (eventId,sh,sot,source="MLS") => ({eventId,matchId:"MLS-MAT-000"+eventId,sh,sot,source});

test("season results sum verified Opta stints, overriding other provider definitions", () => {
  const first = stint("NY",42,21);
  const stats = cache(first,{...first},stint("CLB",25,9));
  const result = currentShots(stats,year,id,{asa:{shots:55,sot:26},espnLog:[m("101",20,12,"ESPN")]});
  assert.deepEqual(result,{sh:67,so:30,shotSource:SHOT_SOURCES.season,matchShotCoverage:null});
  assert.deepEqual(currentShots(cache(stint("CLB",0,0)),year,id),{sh:0,so:0,shotSource:SHOT_SOURCES.season,matchShotCoverage:null});
});

test("unscoped/partial/conflicting Opta stints fall back to a measured, labeled pair", () => {
  const first = stint("NY",42,21);
  for (const bad of [cache(first,stint("NY",41,21)),cache(first,stint("CLB",undefined,9)),
    cache(first,{...stint("CLB",25,9),competition_id:"MLS-COM-000005"}),
    cache(first,{...stint("CLB",25,9),season:2025}),cache(stint("CLB",5,6))]) {
    const result = currentShots(bad,year,id,{asa:{shots:55,sot:26}});
    assert.deepEqual(result,{sh:55,so:26,shotSource:SHOT_SOURCES.asa,matchShotCoverage:null});
  }
  assert.equal(currentShots({},year,id,{asa:{shots:8,sot:9}}).shotSource,null);
  assert.equal(currentShots({},year,id,{asa:{shots:8,sot:null}}).sh,null);
});

test("fallback logs need exact verified coverage, measured pairs, and unique identifiers", () => {
  const game = m("101",4,3), zero = m("102",0,0);
  assert.deepEqual(currentShots({},year,id,{matchLog:[game,zero],appearances:2}),
    {sh:4,so:3,shotSource:SHOT_SOURCES.logs,matchShotCoverage:null});
  assert.equal(currentShots({},year,id,{matchLog:[game],appearances:2}).sh,null);
  assert.equal(currentShots({},year,id,{matchLog:[game,m(101,2,1)],appearances:2}).sh,null);
  assert.equal(currentShots({},year,id,{matchLog:[game,m("102",2,3)],appearances:2}).sh,null);
  assert.equal(currentShots({},year,id,{matchLog:[game,m("102",2,1,"ESPN")],appearances:2}).sh,null);
  assert.equal(currentShots({},year,id,{matchLog:[{...game,matchId:null}],appearances:1}).sh,null);
  assert.equal(currentShots({},year,id,{espnLog:[game],appearances:2}).sh,null);
  assert.equal(currentShots({},year,id,{espnLog:[m("101",4,null,"ESPN")],appearances:1}).sh,null);
  assert.equal(currentShots({},year,id,{espnLog:[m("101",4,3,"ESPN")],appearances:1}).shotSource,SHOT_SOURCES.espn);
});

test("complete MLS log conflicts must be reported, while partial and mixed-provider logs are not compared", () => {
  const matchLog = [m("101",15,6)];
  const shots = currentShots(cache(stint("NY",14,6)),year,id,{matchLog,appearances:1});
  assert.deepEqual(shots.matchShotCoverage,{observed:[15,6],expected:[14,6]});
  const row = {...shots, matchLog, matchLogCoverage:{expected:1}};
  assert.ok(validShotEvidence(row));
  assert.ok(!validShotEvidence({...row,matchShotCoverage:null}));
  assert.ok(!validShotEvidence({...row,so:20}));
  assert.ok(!validShotEvidence({...row,shotSource:"unknown"}));
  assert.equal(currentShots(cache(stint("NY",14,6)),year,id,{matchLog,appearances:2}).matchShotCoverage,null);
  assert.equal(currentShots(cache(stint("NY",14,6)),year,id,{matchLog:[m("101",15,6,"ESPN")],appearances:1}).matchShotCoverage,null);
});

test("the serving cache preserves and reconciles sourced shots", () => {
  const live=require("../public/data/mls-cache.json");
  const raw=require("../public/data/stats-cache.json");
  assert.equal(live.shotEvidenceVersion,1);
  let measured=0;
  for (const player of live.players) {
    assert.ok(Object.hasOwn(player,"shotSource"),player.n);
    assert.ok(validShotEvidence(player),player.n);
    if (player.shotSource !== SHOT_SOURCES.season) continue;
    measured++;
    const calculated=currentShots(raw,raw.meta.season,player.sportecId,{
      matchLog:player.matchLog, appearances:player.matchLogCoverage?.expected,
    });
    assert.deepEqual([player.sh,player.so,player.shotSource,player.matchShotCoverage],
      [calculated.sh,calculated.so,calculated.shotSource,calculated.matchShotCoverage], player.n);
  }
  assert.ok(measured > 0);
});
