const { test } = require("node:test");
const assert = require("node:assert/strict");
const { recentFinals, playoffFinals, mentionedTeams } = require("../src/data/ask-record.mjs");
const playoffs = require("../public/data/playoffs-2026.json");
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
test("Ask does not confuse stale postseason rows and missing scores with league finals", () => {
  const date="2026-11-29T02:00Z", base={date,home:"A",away:"B",completed:true,homeScore:0,awayScore:0};
  assert.deepEqual(recentFinals([base,{...base,phase:"regular",awayScore:null},{...base,phase:"regular"}],2026,now),
    [["2026-11-28","A",0,0,"B"]]);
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
    Response.json(url.pathname.endsWith("playoffs-2026.json")?playoffs:packedContext)}};
  const request=new Request("https://test.invalid/api/ask",{method:"POST",body:JSON.stringify({question:"How did Dallas do? How many goals did Rafael Navarro score for Colorado?"})});
  const result=await endpoint.onRequestPost({request,env});
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{answer:"Dallas won the shootout."});
});
