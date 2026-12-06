const { test } = require("node:test");
const assert = require("node:assert/strict");
const { regularSeasonTeamForm, publishedClubForm } = require("../src/data/team-form.js");
const teams = { AAA: { id:"1" }, BBB: { id:"2" } };
const row = { team:"AAA", w:2, d:3, l:1, pts:9 };
const game = (day, home, away) => ({
  id:String(day), date:`2026-03-${String(day).padStart(2,"0")}T20:00:00Z`,
  competitions:[{status:{type:{completed:true}},competitors:[
    {team:{id:"1"},homeAway:"home",score:String(home)},
    {team:{id:"2"},homeAway:"away",score:String(away)},
  ]}],
});

test("last five regular-season results are chronological and baseline is season PPG", () => {
  const fixtures = [game(1,3,1),game(2,0,0),game(3,1,2),game(4,1,0),game(5,1,1),game(6,2,2)];
  const board = {events: [game(9,9,0), ...fixtures.slice().reverse(), fixtures[4]]};
  const data = regularSeasonTeamForm(board, fixtures.map(f=>f.id), teams, [row], 2026);
  assert.deepEqual(publishedClubForm(data, 2026, row), { results:["D","L","W","D","D"], delta:-0.3, recent:6, label:"-0.30" });
  assert.equal(publishedClubForm(data, "2027-sprint", row), null);
  assert.equal(publishedClubForm(data, 2026, {...row,pts:10}), null);
});

test("missing or invalid scores never create a draw or a partial form record", () => {
  const fixtures = [game(1,3,1),game(2,0,0),game(3,1,2),game(4,1,0),game(5,1,1),game(6,2,2)];
  fixtures[5].competitions[0].competitors[0].score = null;
  const data=regularSeasonTeamForm({events:fixtures},fixtures.map(f=>f.id),teams,[row],2026);
  assert.deepEqual(data.clubs, {});
});

test("a genuine zero delta is shown, and published LAFC form matches the standings", () => {
  const sample={team:"AAA",w:0,d:5,l:0,pts:5};
  const fixtures=[1,2,3,4,5].map(day=>game(day,0,0));
  assert.equal(publishedClubForm(regularSeasonTeamForm({events:fixtures},fixtures.map(f=>f.id),teams,[sample],2026),2026,sample).label,"0.00");
  const data=require("../public/data/team-form-2026.json");
  assert.equal(Object.keys(data.clubs).length,30);
  const form=publishedClubForm(data,2026,{team:"LAFC",w:12,d:11,l:11,pts:47});
  assert.deepEqual(form,{results:["W","D","D","L","L"],delta:-0.38,recent:5,label:"-0.38"});
});
