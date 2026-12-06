const assert=require("node:assert/strict");
const {test}=require("node:test");
const {applyMarketValues,freshDate}=require("../src/data/market-values.js");
const {optaDisplay,rosterLeagueAge}=require("../src/data/display-coverage.js");
const {fromCsv}=require("../fetch-market-values.js");
const display=import("../src/ui/player-display.mjs");
const trade=import("../src/trade/trade-rules.mjs");

test("valuation joins require one same-club full name or a reviewed same-club alias",()=>{
  const meta={asOf:"2026-06-10"};
  const e=(name,club,mvUsd)=>({name,club,mvUsd,valuationAsOf:meta.asOf,contractExpiry:"2027-12-31"});
  const store={...meta,entries:[
    e("Matt Turner","New England Revolution",7700000),e("Héctor Herrera","Houston Dynamo",2750000),
    e("Lionel Messi","Club Internacional de Fútbol Miami",15000000),
    e("Same Name","Columbus Crew",600000),e("Same Name","Columbus Crew",650000),
    e("Twin Name","Columbus Crew",650000),
  ]};
  const p=(n,t)=>({n,t,mv:7700000,contractExpiry:"2026-06-30"});
  const cache={players:[p("Gavin Turner","DC"),p("Andrés Herrera","CLB"),p("M. Turner","NE"),p("Same Name","CLB"),
    p("Leo Messi","MIA"),p("Matt Turner","NE"),p("Twin Name","CLB"),p("Twin Name","CLB"),{...p("Lionel Messi","MIA"),departed:true}]};
  assert.equal(applyMarketValues(cache,store,Date.parse("2026-12-06")),2);
  for(const i of [0,1,2,3,6,7,8]) {
    assert.equal(cache.players[i].mv,0);assert.ok(!Object.hasOwn(cache.players[i],"contractExpiry"));
  }
  assert.equal(cache.players[4].mv,15000000);
  assert.equal(cache.players[5].mvAsOf,meta.asOf);
  assert.equal(cache.players[5].contractExpiry,undefined);
});

test("market refresh uses the stored date and rejects invalid or empty downloads",()=>{
  const now=Date.parse("2026-12-06T07:00Z");
  assert.equal(freshDate("2026-06-10",now,6),false);
  assert.equal(freshDate("2026-12-05",now,6),true);
  assert.equal(freshDate("2026-12-08",now,6),false);
  assert.throws(()=>fromCsv(Buffer.from("<html>Download blocked</html>")),/schema/);
  assert.throws(()=>fromCsv(Buffer.from("name,current_club_domestic_competition_id,market_value_in_eur,current_club_name,player_id\n")),/usable/);
});

test("bio formatting preserves 14.8, excludes unknowns and carries inches into feet",async()=>{
  const {formatHeight,sourceAge}=await display;
  assert.equal(formatHeight(182),"6′0″");
  assert.equal(formatHeight(null),"—");
  assert.equal(formatHeight(0),"—");
  assert.equal(sourceAge(14.8),14.8);
});

test("display-only passing coverage prefers ASA; Opta can supply observed rate but never expected",async()=>{
  const {passingDisplay,formatPct,keeperDisplay}=await display;
  const p={pp:0,xpp:0,...optaDisplay({passes_sum:557,passes_successful_sum:510,goalkeeper_saves:0,goals_conceded:0})};
  const result=passingDisplay(p,true);
  assert.equal(formatPct(result.passComp),"91.6%");
  assert.equal(result.passSource,"MLS (Opta)");
  assert.equal(result.xPassComp,null);
  assert.equal(result.passAboveExp,null);
  assert.equal(passingDisplay({asaPassPct:0,asaXPassPct:75},true).passAboveExp,"-75.0");
  assert.equal(optaDisplay({passes_sum:2,passes_successful_sum:0}).optaPassPct,0);
  assert.equal(optaDisplay({passes_sum:2}).optaPassPct,null);
  assert.equal(optaDisplay({passes_sum:2,passes_successful_sum:3}).optaPassPct,null);
  assert.deepEqual(keeperDisplay(p,true),{saves:0,cleanSheets:null,goalsConceded:0});
  assert.deepEqual(keeperDisplay(p,false),{saves:null,cleanSheets:null,goalsConceded:null});
});

test("value rankings omit unmatched or stale estimates even when a numeric value exists",async()=>{
  const {rankableMarketValue}=await display;
  const now=Date.parse("2026-12-06T08:00Z");
  assert.equal(rankableMarketValue({marketValue:110000,marketValueAsOf:"2026-12-06"},now),true);
  assert.equal(rankableMarketValue({marketValue:800000,marketValueAsOf:"2026-06-10"},now),false);
  assert.equal(rankableMarketValue({marketValue:800000},now),false);
});

test("Trade Machine checks senior slots independently and uses league-year age and dated GAM",async()=>{
  const {tmCharge,tmEvaluate,TM_GAM,TM_GAM_AS_OF}=await trade;
  const player = id => ({id,rosterCategory:"Senior",salary:113400});
  const rA=Array.from({length:20},(_,i)=>player(i+1)), incoming=player(99);
  const result=tmEvaluate({rosterA:rA,rosterB:[incoming],outA:[],outB:[incoming]});
  assert.equal(result.legal,false);
  assert.match(result.teamA.violations.join(" "),/21 senior players/);
  assert.equal(tmCharge({isU22:true,rosterLeagueAge:20,salary:800000}),150000);
  assert.equal(tmCharge({isU22:true,rosterLeagueAge:21,salary:805000}),200000);
  assert.equal(tmCharge({isDP:true,rosterLeagueAge:23,salary:1000000}),200000);
  assert.equal(tmCharge({isDP:true,rosterLeagueAge:24,salary:1000000}),803125);
  assert.equal(rosterLeagueAge("2005-12-30",2026),21);
  assert.equal(rosterLeagueAge(null,2026),null);
  assert.equal(TM_GAM.CLB,2365353);
  assert.equal(TM_GAM_AS_OF,"2026-09-15");
});

test("Opta fallback uses complete verified season stints, not first-club stats",()=>{
  const {optaSeasonDisplay}=require("../src/data/display-coverage.js");
  const ids={competition_id:"MLS-COM-000001",season_id:"test-season"};
  const row=(team,completed,attempted)=>({...ids,player_id:"player",team_id:team,season:2026,passes_sum:attempted,passes_successful_sum:completed});
  const first=row("A",15,20),second=row("B",100,100);
  const cache={meta:ids,players:{player:first},scoringStints:{player:[first,second]}};
  assert.equal(optaSeasonDisplay(cache,2026,"player").optaPassPct,100*115/120);
  cache.scoringStints.player[1]=row("B",undefined,undefined);
  assert.equal(optaSeasonDisplay(cache,2026,"player").optaPassPct,null);
  assert.equal(optaSeasonDisplay(cache,2025,"player").optaPassPct,null);
});

test("recent-form arrows require enough actual recorded appearances",async()=>{
  const {recordedFormTrend}=await import("../src/analytics/form.mjs");
  const log=Array.from({length:8},(_,i)=>({g:i>=3?1:0,mins:90}));
  assert.equal(recordedFormTrend([], "Forward"),null);
  assert.equal(recordedFormTrend(log.slice(1),"Forward"),null);
  assert.equal(recordedFormTrend(log,"Forward"),"up");
  assert.equal(recordedFormTrend([...log].reverse(),"Forward"),"down");
});
