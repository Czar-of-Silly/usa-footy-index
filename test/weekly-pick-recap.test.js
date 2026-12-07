const {test}=require("node:test");
const assert=require("node:assert/strict");
const api=Promise.all([import("../src/data/weekly-pick-recap.mjs"),import("../src/data/scout-picks.mjs")]);
const kickoff="2026-12-13T01:30:00Z";
const now=Date.parse("2026-12-13T22:00:00Z");
const saved=Date.parse("2026-12-06T22:00:00Z");
const f=(id,opts={})=>({season:2026,competition:"regular-season",id,home:"CLB",away:"NYC",date:kickoff,...opts});
const final=(fixture,opts={})=>({...fixture,completed:true,homeScore:2,awayScore:1,...opts});

test("recap uses Monday–Sunday Eastern kickoff weeks across DST and year boundaries",async()=>{
  const [{scoutWeek}]=await api;
  assert.equal(scoutWeek("2026-12-14T04:59:00Z").key,"2026-12-07");
  assert.equal(scoutWeek("2026-12-14T05:00:00Z").key,"2026-12-14");
  assert.equal(scoutWeek("2026-03-09T03:59:00Z").key,"2026-03-02");
  assert.equal(scoutWeek("2026-03-09T04:00:00Z").key,"2026-03-09");
  assert.equal(scoutWeek("2027-01-01T02:00:00Z").end,"2027-01-03");
  assert.equal(scoutWeek("not a date"),null);
});

test("recap scores verified draws and playoff advancement but excludes pending and upcoming picks from share totals",async()=>{
  const [{weeklyPickRecaps,recapShareLine},{scoutSavePick}]=await api;
  const playoff=f("2",{competition:"playoffs",advancePick:true});
  const all=[f("1"),playoff,f("3"),f("4",{date:"2026-12-14T02:00:00Z"})];
  const picks=all.map((fixture,i)=>scoutSavePick(2026,fixture,["draw","home","home","away"][i],saved,null));
  const week=weeklyPickRecaps({season:2026,picks,now,verifiedFinals:[
    final(all[0],{homeScore:1}),final(playoff,{winner:"NYC",homeScore:1,homePens:4,awayPens:5}),
  ]})[0];
  assert.deepEqual([week.correct,week.settled,week.pending,week.upcoming],[1,2,1,1]);
  assert.equal(recapShareLine(week),"1 of 2 verified picks correct");
  assert.equal(recapShareLine({...week,settled:0}),null);
  assert.equal(week.rows.find(r=>r.pick.id==="2").result.outcome,"away");
});

test("recap does not settle fictitious, future, non-final or contradictory matches",async()=>{
  const [{weeklyPickRecaps},{scoutSavePick}]=await api;
  const fixture=f("1"), pick=scoutSavePick(2026,fixture,"home",saved,null);
  for (const verifiedFinals of [
    [final(fixture,{season:2025})],[final(fixture,{competition:"playoffs"})],
    [final(fixture,{away:"MIA"})],[final(fixture,{date:"2026-12-06T20:00:00Z"})],
    [final(fixture,{date:"2026-12-15T00:00:00Z"})],[final(fixture,{completed:false})],
    [final(fixture),final(fixture,{homeScore:0})],
  ]) {
    const w=weeklyPickRecaps({season:2026,picks:[pick],verifiedFinals,now})[0];
    assert.equal(w.pending,1);
    assert.equal(w.settled,0);
  }
});

test("a verified corrected kickoff controls the score week; picks stay isolated to their own season",async()=>{
  const [{weeklyPickRecaps},{scoutSavePick}]=await api;
  const fixture=f("1"), pick=scoutSavePick(2026,fixture,"home",saved,null);
  const verifiedFinals=[final(fixture,{date:"2026-12-14T16:00:00Z"})];
  const later=Date.parse("2026-12-15T22:00:00Z");
  const w=weeklyPickRecaps({season:2026,picks:[pick,pick],verifiedFinals,now:later})[0];
  assert.equal(w.key,"2026-12-14");
  assert.equal(w.correct,1);
  assert.equal(w.settled,1);
  assert.deepEqual(weeklyPickRecaps({season:2025,picks:[pick],verifiedFinals,now:later}),[]);
});
