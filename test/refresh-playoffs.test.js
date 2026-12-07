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

const slots = { home:{id:"131556",abbreviation:"TBD Home"}, away:{id:"131554",abbreviation:"TBD Away"} };
const cup = options => createEvent("401938809",{date:"2026-12-18T20:00Z",phase:"mls-cup",scores:[0,0],...options});
function tbdCup(options) {
  const event = cup(options);
  event.status = structuredClone(event.competitions[0].status);
  for (const c of event.competitions[0].competitors) {
    c.team = { ...slots[c.homeAway] };
    c.id = c.team.id;
  }
  return event;
}

test("ESPN bracket slots are not clubs and cannot mask missing, duplicate, or spoofed identities", () => {
  const payload = structuredClone(teams);
  const list = payload.sports[0].leagues[0].teams;
  list.push({team:slots.home},{team:slots.away});
  assert.deepEqual(verifiedClubMap(payload,clubs),identities);
  list.push({team:slots.home});
  assert.throws(()=>verifiedClubMap(payload,clubs),/Unverified MLS club identity/);
  list.pop();
  list.push({team:{id:"44",abbreviation:"TBD Home"}});
  assert.throws(()=>verifiedClubMap(payload,clubs),/Unverified MLS club identity/);
  list.pop();
  list.push({team:{id:"131556",abbreviation:"Unexpected"}});
  assert.throws(()=>verifiedClubMap(payload,clubs),/Unverified MLS club identity/);
  list.pop();
  list.shift();
  assert.throws(()=>verifiedClubMap(payload,clubs),/Missing MLS club identities/);
});

test("only the announced future unresolved Cup fixture is withheld; verified finals can update", () => {
  const next = build([createEvent("100",{completed:true,scores:[4,2]}),tbdCup()]);
  assert.deepEqual(next.games.map(({id,homeScore,awayScore})=>[id,homeScore,awayScore]), [["100",4,2]]);
  const resolved = build([createEvent("100",{completed:true,scores:[4,2]}),cup()],next);
  assert.equal(resolved.games.find(g=>g.round==="cup")?.home,"t0");
  assert.throws(()=>build([createEvent("100",{completed:true,scores:[4,2]}),tbdCup()],resolved),/Unverified playoff fixture/);
});

function partialCup(realSide, options) {
  const event = tbdCup(options);
  const real = event.competitions[0].competitors.find(c => c.homeAway === realSide);
  real.team = realSide === "home" ? { id:"1", abbreviation:"t0" } : { id:"2", abbreviation:"t1" };
  real.id = real.team.id;
  return event;
}

test("a finished conference final publishes with either Cup slot still unresolved", () => {
  const scheduled = createEvent("102",{phase:"eastern-conference-playoffs---finals"});
  const result = createEvent("102",{phase:"eastern-conference-playoffs---finals",completed:true,scores:[2,1]});
  const previous = build([scheduled]);
  for (const side of ["home","away"]) {
    const next = build([result,partialCup(side)],previous);
    assert.deepEqual(next.games.map(({id,completed,homeScore,awayScore})=>[id,completed,homeScore,awayScore]),
      [["102",true,2,1]]);
    const resolved = build([result,cup()],next);
    assert.equal(resolved.games.find(g=>g.round==="cup")?.away,"t1");
    assert.throws(()=>build([result,partialCup(side)],resolved),/Unverified playoff fixture/);
    assert.throws(()=>build([scheduled,partialCup(side)],next),/lost a previously verified result/);
  }
});

test("rejects a partial Cup fixture with the wrong club identity, slot, status, or kickoff", () => {
  const other = createEvent("100",{completed:true});
  const wrongClub = partialCup("home");
  wrongClub.competitions[0].competitors[0].team.abbreviation = "t1";
  const unknownClub = partialCup("away");
  unknownClub.competitions[0].competitors[1].team = {id:"99",abbreviation:"t1"};
  unknownClub.competitions[0].competitors[1].id = "99";
  const swappedSlot = partialCup("home");
  swappedSlot.competitions[0].competitors[1] = {homeAway:"away",id:slots.home.id,team:slots.home};
  const live = partialCup("away");
  live.status.type = {name:"STATUS_IN_PROGRESS", state:"in", completed:false};
  live.competitions[0].status = structuredClone(live.status);
  for (const bad of [wrongClub,unknownClub,swappedSlot,live,partialCup("away",{date:now}),
    partialCup("home",{completed:true}),partialCup("away",{phase:"western-conference-playoffs---finals"})]) {
    assert.throws(()=>build([other,bad]),/Unverified playoff fixture/);
  }
});

test("rejects an overdue, live, played, mismatched, mislabeled, or duplicated Cup placeholder", () => {
  const other = createEvent("100",{completed:true});
  const live = tbdCup();
  live.competitions[0].status.type = {name:"STATUS_IN_PROGRESS",state:"in",completed:false};
  const conflict = tbdCup();
  conflict.status.type.state = "in";
  const partial = tbdCup();
  partial.competitions[0].competitors[1].team = {id:"2"};
  const spoof = tbdCup();
  spoof.competitions[0].competitors[1].team.abbreviation = "TBD Home";
  const score = tbdCup();
  score.competitions[0].competitors[1].score = "1";
  for (const bad of [live, conflict, partial, spoof, score, tbdCup({date:now}), tbdCup({completed:true}),
    tbdCup({phase:"western-conference-playoffs---finals"})]) {
    assert.throws(()=>build([other,bad]),/Unverified playoff fixture/);
  }
  assert.throws(()=>build([other,tbdCup(),cup()]),/Unverified playoff fixture/);
  assert.throws(()=>build([...Array(999).fill(other),tbdCup()]),/Incomplete playoff scoreboard/);
});
