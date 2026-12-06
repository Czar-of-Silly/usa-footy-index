const { test }=require("node:test");
const assert=require("node:assert/strict");
const { leagueMatches, playoffRound, verifiedPlayoffs, roundOneSeries, PLAYOFF_FORMATS }=require("../src/data/playoffs.js");
const { seasonConfig }=require("../src/season/catalog.js");
const season=seasonConfig(2026);
const teams=Object.fromEntries(Array.from({length:30},(_,i)=>[i===0?"CLB":i===1?"NE":"T"+i,{id:i+1}]));
const event=(id, round, opt={})=>({
  id, date:opt.date || "2026-12-06T00:30Z", season:{year:opt.year||2026,slug:round},
  competitions:[{status:{type:{name:opt.scheduled?"STATUS_SCHEDULED":opt.pens?"STATUS_FINAL_PEN":"STATUS_FULL_TIME", state:opt.scheduled?"pre":"post", completed:!opt.scheduled}},
    competitors:[
      {team:{id:1},homeAway:"home",score:opt.pens?"1":"2",winner:!opt.scheduled,shootoutScore:opt.pens?.[0]},
      {team:{id:opt.away||2},homeAway:"away",score:"1",winner:false,shootoutScore:opt.pens?.[1]}]}],
});
test("strictly splits verified MLS playoff stages including ESPN's singular conference final",()=>{
  assert.deepEqual(playoffRound(event("1","eastern-conference-playoffs---final"),season),{round:"finals",conference:"eastern"});
  assert.deepEqual(playoffRound(event("2","mls-cup"),season),{round:"cup",conference:null});
  for (const e of [event("1","regular-season"),event("1","all-star-game"),event("1","mls-cup",{year:2025}),event("1","mls-cup",{date:"2027-01-02T00:00Z"}),event("1","leagues-cup")])
    assert.equal(playoffRound(e,season),null);
  assert.equal(playoffRound(event("1","mls-cup"),seasonConfig("2027-sprint")),null);
  assert.match(PLAYOFF_FORMATS["2027-sprint"].summary,/Eight.*single elimination/);
  assert.match(PLAYOFF_FORMATS["2027-28"].summary,/Five.*11.*two-leg aggregate/);
});
test("keeps shootout tallies separate; future matches aren't shown as 0-0",()=>{
  const events=[event("2","mls-cup",{scheduled:true}),event("1","eastern-conference-playoffs---semifinals",{pens:[5,3]})];
  const {games:[semi,cup]}=verifiedPlayoffs([{events}],season,1000,teams);
  assert.deepEqual([semi.homeScore,semi.awayScore,semi.homePens,semi.awayPens,semi.winner],[1,1,5,3,"CLB"]);
  assert.deepEqual([cup.homeScore,cup.awayScore,cup.winner],[null,null,null]);
});
test("rejects unknown participants, contradictory shootouts, truncation and lost results",()=>{
  const p=events=>verifiedPlayoffs([{events}],season,1000,teams);
  assert.throws(()=>p([event("1","mls-cup",{away:200})]),/Unverified playoff fixture/);
  assert.throws(()=>p([event("1","mls-cup",{pens:[3,5]})]),/Unverified playoff result/);
  assert.throws(()=>verifiedPlayoffs([{events:[event("1","mls-cup")]}],season,1,teams),/Incomplete/);
  const previous=p([event("1","mls-cup")]);
  assert.throws(()=>verifiedPlayoffs([{events:[]}],season,1000,teams,previous),/lost/);
});
test("a best-of-three sweep is two wins, including a shootout win, not aggregate goals",()=>{
  const events=[event("1","eastern-conference-playoffs---round-one"),event("2","eastern-conference-playoffs---round-one",{pens:[5,3]}),event("3","eastern-conference-playoffs---round-one",{scheduled:true})];
  const [series]=roundOneSeries(verifiedPlayoffs([{events}],season,1000,teams).games);
  assert.equal(series.winner,"CLB");
  assert.deepEqual(series.wins,{CLB:2,NE:0});
  assert.deepEqual(series.games.map(g=>g.id),["1","2"]);
});
test("legacy cache does not feed 2026 postseason games into season form or matchup data",()=>{
  const regular={date:"2026-11-08T00:00Z"}, playoff={date:"2026-11-20T00:30Z"}, tagged={phase:"regular",date:"2026-11-22T00:00Z"};
  assert.deepEqual(leagueMatches([regular,playoff,tagged,{...regular,phase:"playoff"}],2026),[regular,tagged]);
  const published=require("../public/data/playoffs-2026.json");
  assert.equal(published.season,2026);
  assert.ok(published.games.some(g=>g.round==="semifinals" && [g.home,g.away].includes("CLB")));
});
