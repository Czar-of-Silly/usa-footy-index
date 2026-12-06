const { test } = require("node:test");
const assert = require("node:assert/strict");
const { isPollingWindow, verifiedClubMap, buildPlayoffRefresh } = require("../scripts/refresh-playoffs.js");
const now = "2026-12-07T13:00Z";
const clubs = Array.from({length:30}, (_,i) => ({ abbr:"t"+i }));
const teams = { sports:[{slug:"soccer",leagues:[{slug:"usa.1",teams:clubs.map((t,i)=>({team:{abbreviation:t.abbr,id:String(i+1)}}))}]}] };
const identities = verifiedClubMap(teams,clubs);
const createEvent = (id, options = {}) => {
  const { completed = false, date = "2026-12-06T23:30Z", phase = "eastern-conference-playoffs---semifinals",
          year = 2026, scores = [1,0], status = completed ? "STATUS_FULL_TIME" : "STATUS_SCHEDULED" } = options;
  return { id, date, season:{year,slug:phase}, competitions:[{
    status:{type:{name:status,description:status,state:completed?"post":"pre",completed}},
    competitors:[{
      homeAway:"home",team:{id:"1"},score:String(scores[0]),winner:completed&&scores[0]>scores[1],
    },{
      homeAway:"away",team:{id:"2"},score:String(scores[1]),winner:completed&&scores[1]>scores[0],
    }],
  }] };
};
const empty = { season:2026,games:[] };
const build = (events, previous = empty) => buildPlayoffRefresh({events}, identities, previous, now);

test("2026 MLS playoff polling opens on Nov 19 ET, runs Monday, and closes after the final next day", () => {
  assert.equal(isPollingWindow("2026-11-19T04:59:59Z"),false);
  assert.equal(isPollingWindow("2026-11-19T05:00:00Z"),true);
  assert.equal(isPollingWindow(now),true);
  assert.equal(isPollingWindow("2026-12-20T04:59:59Z"),true);
  assert.equal(isPollingWindow("2026-12-20T05:00:00Z"),false);
  assert.equal(isPollingWindow(now,"2027-sprint"),false);
  assert.equal(isPollingWindow("2027-11-20T20:00Z"),false);
});

test("refresh publishes the verified Sunday final and ignores regular-season or wrong-year records", () => {
  const old = build([createEvent("100")]);
  const next = build([createEvent("100",{completed:true}),createEvent("99",{phase:"regular-season"}),createEvent("101",{year:2027})],old);
  assert.equal(next.games.length,1);
  assert.equal(next.games[0].winner,"t0");
  assert.equal(next.games[0].homeScore,1);
  assert.equal(old.games[0].completed,false);
});

test("a lost or contradictory final result fails closed while a missing scheduled fixture is retained", () => {
  const final = createEvent("100",{completed:true});
  const scheduled = createEvent("101",{date:"2026-12-11T23:30Z"});
  const prior = build([final,scheduled]);
  assert.throws(()=>build([scheduled],prior),/lost a previously verified result/);
  assert.throws(()=>build([createEvent("100",{completed:true,scores:[2,0]})],prior),/verified playoff score changed/);
  assert.deepEqual(build([final],prior),prior);
});

test("empty/truncated feed, wrong-date fixtures, and unknown finished statuses fail closed", () => {
  assert.throws(()=>build([]),/No verified/);
  assert.throws(()=>build(Array(1000).fill(createEvent("100"))),/Incomplete/);
  assert.throws(()=>build([createEvent("100",{date:"2026-11-15T20:00Z"})]),/outside the announced window/);
  assert.throws(()=>build([createEvent("100",{completed:true,status:"STATUS_UNKNOWN"})]),/Unverified current status/);
  assert.throws(()=>build([createEvent("100",{date:"2026-12-18T20:00Z",completed:true})]),/Unverified current status/);
  const duplicate = structuredClone(teams);
  duplicate.sports[0].leagues[0].teams[1].team.id = "1";
  assert.throws(()=>verifiedClubMap(duplicate,clubs),/Unverified MLS club identity/);
});
