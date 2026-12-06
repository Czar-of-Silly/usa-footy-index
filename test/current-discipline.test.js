const { test } = require("node:test");
const assert = require("node:assert/strict");
const { currentDiscipline } = require("../src/data/current-discipline");
const meta = { competition_id: "MLS-COM-000001", season_id: "current" };
const row = (team_id, more) => ({ ...meta, season:2026, player_id:"p", team_id, fouls_sum:0,
  cards_yellow:0, cards_yellow_red:0, cards_red:0, matches_played:0, ...more });
const cache = (rows, first) => ({meta,scoringStints:{p:rows},players:{p:first}});

test("sums official discipline across clubs, counting second-yellow dismissals as red cards", () => {
  const a = row("A", {fouls_sum:22,cards_yellow:3,cards_red:1,matches_played:10});
  const b = row("B", {fouls_sum:6,cards_yellow:2,cards_yellow_red:1,matches_played:3});
  assert.deepEqual(currentDiscipline(cache([a,a,b]),2026,"p"),{fl:28,yc:5,rc:2,appearances:13});
});

test("an explicit zero is measured; a missing or conflicting club count stays unknown", () => {
  const a = row("A");
  assert.deepEqual(currentDiscipline(cache([a]),2026,"p"),{fl:0,yc:0,rc:0,appearances:0});
  const b = row("B",{cards_red:undefined,matches_played:undefined});
  assert.deepEqual(currentDiscipline(cache([a,b]),2026,"p"),{fl:0,yc:0,rc:null,appearances:null});
  assert.deepEqual(currentDiscipline(cache([a,row("A",{fouls_sum:2}),a]),2026,"p"),{fl:null,yc:0,rc:0,appearances:0});
});

test("legacy single club can re-use verified fields, but never assign them to a new club", () => {
  const legacy = team_id => ({...meta,season:2026,player_id:"p",team_id});
  const a = row("A",{fouls_sum:8});
  const unavailable = {fl:null,yc:null,rc:null,appearances:null};
  assert.deepEqual(currentDiscipline(cache([legacy("A")],a),2026,"p"),{fl:8,yc:0,rc:0,appearances:0});
  assert.deepEqual(currentDiscipline(cache([legacy("B")],a),2026,"p"),unavailable);
  assert.deepEqual(currentDiscipline(cache([legacy("A"),legacy("B")],a),2026,"p"),unavailable);
  assert.deepEqual(currentDiscipline(cache([row("A",{player_id:"different"})],a),2026,"p"),unavailable);
  assert.deepEqual(currentDiscipline(cache([a],a),2025,"p"),unavailable);
});
