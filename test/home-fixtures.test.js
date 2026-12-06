const test = require("node:test");
const assert = require("node:assert/strict");
const {homePlayoffSlate, playoffScoreLine} = require("../src/data/home-fixtures.mjs");
const {publishedClubForm} = require("../src/data/team-form.js");

const now = Date.parse("2026-12-06T16:00Z");
const completed = {id: "crew", home: "NE", away: "CLB", date: "2026-12-06T00:30Z", completed: true, winner: "NE", homeScore: 2, awayScore: 1};
const scheduled = {id: "future", home: "SJ", away: "VAN", date: "2026-12-07T00:30Z", status:"Scheduled"};
test("homepage can show a recent playoff final and a coming fixture separately", () => {
  const invalid = {...completed, id:"unverified", homeScore:null};
  const past = {...scheduled, id:"past", date:"2026-12-04T00:30Z"};
  const cancelled = {...scheduled, id:"cancelled", status:"Canceled"};
  const inProgress = {...past, id:"live", inProgress:true, homeScore:1, awayScore:0};
  assert.deepEqual(homePlayoffSlate([scheduled, completed, invalid, past, cancelled, inProgress], {now}), {
    latest: [completed], upcoming: [inProgress, scheduled],
  });
  assert.deepEqual(homePlayoffSlate([scheduled, completed], {now, club:"CLB", limit:1}), {
    latest: [completed], upcoming: [],
  });
});
test("playoff scorelines label shootouts and do not show guessed scores", () => {
  assert.equal(playoffScoreLine(scheduled), "SJ vs VAN");
  assert.equal(playoffScoreLine(completed), "NE 2–1 CLB");
  assert.equal(playoffScoreLine({...completed, homeScore:1, homePens:4, awayPens:3}), "NE 1–1 CLB (4–3 pens)");
});
test("verified final five regular-season results are available for Columbus independently of playoffs", () => {
  const form = require("../public/data/team-form-2026.json");
  const standings = require("../public/data/mls-cache-2026.json").standings;
  const clb = standings.find(r => r.team === "CLB");
  assert.deepEqual(publishedClubForm(form, 2026, clb).results, ["W","W","W","W","W"]);
  assert.equal(publishedClubForm(form, 2025, clb), null);
  assert.equal(publishedClubForm(form, 2026, {...clb, pts:0}), null);
});
