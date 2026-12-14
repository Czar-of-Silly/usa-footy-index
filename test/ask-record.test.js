const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mentionedTeams, playoffFinals, regularSeasonMatchContext,
  requestedMatchDates, upcomingPlayoffFixtures } = require("../src/data/ask-record.mjs");
const playoffs = require("./fixtures/playoffs-2026-before-conference-finals.json");
const now = Date.parse("2026-12-06T18:00Z");
test("Ask uses verified postseason finals with ET date, match score and separate shootout winner", () => {
  const results = playoffFinals(playoffs,2026,now);
  const dallas = results.find(g=>g.away==="DAL"&&g.home==="POR");
  assert.deepEqual(dallas,{date:"2026-11-28",round:"Round One · Best of Three",home:"POR",away:"DAL",
    homeGoals:2,awayGoals:2,winner:"DAL",homeShootout:3,awayShootout:5});
  assert.ok(results.some(g=>g.home==="NE"&&g.away==="CLB"&&g.winner==="NE"&&g.homeGoals===2));
  assert.deepEqual(playoffFinals(playoffs,2025,now),[]);
  assert.deepEqual(playoffFinals({season:2026,games:[{...playoffs.games.find(g=>g.home==="POR"),awayPens:null}]},2026,now),[]);
});
const regular = require("../public/data/regular-season-results-2026.json");
const { standings } = require("../public/data/mls-cache-2026.json");
const clubs = new Set(standings.map(s=>s.team));
const auditNow = Date.parse("2026-12-07T16:00Z");
test("Ask selects a bounded verified regular-season head-to-head and scopes explicit ET dates", () => {
  const byClub = regularSeasonMatchContext(regular,2026,standings,{teams:["NE","CLB"],now:auditNow});
  assert.deepEqual(byClub.regularSeasonHeadToHead,[
    {date:"2026-08-30",home:"CLB",away:"NE",homeGoals:1,awayGoals:3},
    {date:"2026-04-18",home:"NE",away:"CLB",homeGoals:2,awayGoals:1},
  ]);
  assert.equal(byClub.recentRegularSeasonResults.length,12);
  assert.ok(byClub.recentRegularSeasonResults.every(r=>[r.home,r.away].some(t=>t==="CLB"||t==="NE")));
  const date = requestedMatchDates("What happened between NE and the Crew on August 30, 2026?",auditNow);
  const dated = regularSeasonMatchContext(regular,2026,standings,{teams:["NE","CLB"],now:auditNow,dates:date});
  assert.deepEqual(dated.regularSeasonHeadToHead,byClub.regularSeasonHeadToHead.slice(0,1));
  assert.ok(dated.recentRegularSeasonResults.every(r=>r.date==="2026-08-30"));
  for(const bad of [{...regular,competition:"playoffs"},{...regular,results:regular.results.slice(1)}]) {
    assert.deepEqual(regularSeasonMatchContext(bad,2026,standings,{now:auditNow}),{
      regularSeasonHeadToHead:[],recentRegularSeasonResults:[],
    });
  }
  const old = requestedMatchDates("How did the Crew do in 2025?",auditNow);
  assert.deepEqual(regularSeasonMatchContext(regular,2026,standings,{now:auditNow,dates:old}).recentRegularSeasonResults,[]);
});
test("Ask supplies only confirmed upcoming playoff pairings and formats kickoff in Eastern time", () => {
  const dates = requestedMatchDates("Who plays on Dec 12?",auditNow);
  const upcoming = upcomingPlayoffFixtures(playoffs,2026,auditNow,{clubs,dates});
  assert.deepEqual(upcoming,[
    {date:"2026-12-12",kickoffET:"6:30 PM EST",round:"Conference Finals",home:"NE",away:"CLT",status:"Scheduled"},
    {date:"2026-12-12",kickoffET:"9:00 PM EST",round:"Conference Finals",home:"VAN",away:"STL",status:"Scheduled"},
  ]);
  assert.deepEqual(upcomingPlayoffFixtures(playoffs,2026,auditNow,{clubs,teams:["NE"]}),[upcoming[0]]);
  const fixture = playoffs.games.find(g=>g.id==="401938766");
  assert.ok(fixture);
  for (const override of [{away:"TBD"},{status:"Postponed"},{inProgress:true},{date:"2026-12-05T22:00Z"}]) {
    assert.deepEqual(upcomingPlayoffFixtures({season:2026,games:[{...fixture,...override}]},2026,auditNow,{clubs}),[]);
  }
  const yesterday = requestedMatchDates("Who played yesterday?",auditNow);
  assert.equal(yesterday.matches("2026-12-06"),true);
  assert.equal(yesterday.matches("2026-12-07"),false);
});
test("Ask selects team records by abbreviation and meaningful names, not by generic club words", () => {
  const clubs=[{team:"NE",name:"New England Revolution"},{team:"NYC",name:"New York City FC"},
    {team:"CLB",name:"Columbus Crew"},{team:"MTL",name:"CF Montréal"}];
  assert.deepEqual(mentionedTeams("How is New England Revolution doing against CLB?",clubs),["NE","CLB"]);
  assert.deepEqual(mentionedTeams("Montreal vs. the Crew",clubs),["CLB","MTL"]);
  assert.deepEqual(mentionedTeams("Which new city has a club?",clubs),[]);
});

test("Ask endpoint supplies keeper leaders and verified playoff winner to the configured provider", async t => {
  const endpoint = await import("../functions/api/ask.js");
  const packedContext = require("../public/data/ask-context.json");
  assert.equal(packedContext.topRatedByPosition.GK.length,10);
  t.mock.method(Date,"now",()=>now);
  const original = globalThis.caches;
  globalThis.caches={default:{match:async()=>null,put:async()=>{}}};
  t.after(()=>{if(original===undefined)delete globalThis.caches;else globalThis.caches=original;});
  t.mock.method(globalThis,"fetch",async (_,options)=>{
    const prompt = JSON.parse(options.body).messages[0].content;
    const packed=JSON.parse(prompt.split("DATA RECORD:\n")[1].split("\n\nREADER'S QUESTION:")[0]);
    assert.equal(packed.topRatedByPosition.GK.length,10);
    assert.ok(packed.recentPlayoffResults.some(x=>x.winner==="DAL"&&x.awayShootout===5&&x.homeShootout===3));
    assert.ok(packed.teamsMentionedInQuestion.DAL.length>0);
    assert.ok(packed.clubScoring.COL.playerStints.some(r=>r[0]==="Rafael Navarro"&&r[1]===10));
    assert.ok(packed.clubScoring.STL.playerStints.some(r=>r[0]==="Rafael Navarro"&&r[1]===9));
    assert.ok(!packed.teamsMentionedInQuestion.COL.some(r=>r[0]==="Rafael Navarro"));
    return Response.json({content:[{text:"Dallas won the shootout."}]});
  });
  const env={ANTHROPIC_API_KEY:"mock-test-only",ASSETS:{fetch:async url=>
    Response.json(url.pathname.endsWith("playoffs-2026.json")?playoffs:
      url.pathname.endsWith("regular-season-results-2026.json")?regular:packedContext)}};
  const request=new Request("https://test.invalid/api/ask",{method:"POST",body:JSON.stringify({question:"How did Dallas do? How many goals did Rafael Navarro score for Colorado?"})});
  const result=await endpoint.onRequestPost({request,env});
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{answer:"Dallas won the shootout."});
});

test("Ask entry point reads both score assets, not the empty published rolling window", async t => {
  const endpoint = await import("../functions/api/ask.js");
  const context = require("../public/data/ask-context.json");
  const paths = [];
  t.mock.method(Date,"now",()=>auditNow);
  const original = globalThis.caches;
  globalThis.caches={default:{match:async()=>null,put:async()=>{}}};
  t.after(()=>{if(original===undefined)delete globalThis.caches;else globalThis.caches=original;});
  const requests=[];
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    assert.equal(url,"https://api.anthropic.com/v1/messages");
    const prompt = JSON.parse(options.body).messages[0].content;
    requests.push(JSON.parse(prompt.split("DATA RECORD:\n")[1].split("\n\nREADER'S QUESTION:")[0]));
    return Response.json({content:[{text:"Mock grounded answer."}]});
  });
  const env={ANTHROPIC_API_KEY:"mock-test-only",ASSETS:{fetch:async url=>{
    paths.push(url.pathname);
    const data={"/data/ask-context.json":context, "/data/playoffs-2026.json":playoffs, "/data/regular-season-results-2026.json":regular}[url.pathname];
    return data?Response.json(data):new Response(null,{status:404});
  }}};
  const ask = question => endpoint.onRequestPost({request:new Request("https://test.invalid/api/ask",{
    method:"POST",body:JSON.stringify({question}),
  }),env});
  assert.equal((await ask("What happened when Columbus played New England this season?")).status,200);
  assert.equal((await ask("Who plays in the conference finals on December 12?")).status,200);
  const [headToHead,upcoming]=requests;
  assert.deepEqual(paths.slice(0,3).sort(),["/data/ask-context.json","/data/playoffs-2026.json","/data/regular-season-results-2026.json"]);
  assert.deepEqual(headToHead.regularSeasonHeadToHead.map(g=>g.date),["2026-08-30","2026-04-18"]);
  assert.ok(headToHead.recentPlayoffResults.some(g=>g.home==="NE"&&g.away==="CLB"&&g.date==="2026-12-05"));
  assert.ok(headToHead.recentRegularSeasonResults.every(g=>g.date<"2026-11-19"));
  assert.deepEqual(upcoming.upcomingPlayoffFixtures.map(g=>g.kickoffET),["6:30 PM EST","9:00 PM EST"]);
  assert.deepEqual(upcoming.recentRegularSeasonResults,[]);
  assert.deepEqual(upcoming.recentPlayoffResults,[]);
  assert.equal(upcoming.recentResults,undefined);
});
