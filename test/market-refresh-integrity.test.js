const assert = require("node:assert/strict");
const test = require("node:test");
const {acceptMarketDownload,assertPublishedMarket} = require("../src/data/market-refresh-integrity");
const {fromCsv,withValuationDates} = require("../fetch-market-values");
const {applyMarketValues} = require("../src/data/market-values");

const priorDay = "2026-12-06", today = "2026-12-07", asOf = "2026-06-02";
// Same identity and valuation as the published Hugo Lloris row; surrounding
// records exercise realistic provider IDs, CSV headers and club boundaries.
const records = Array.from({length:20},(_,i)=>({
  playerId:String(17965+i),name:i===0?"Hugo Lloris":"Fixture Player "+i,
  club:i<10?"Los Angeles Football Club":"Columbus Crew",
  mvEur:1000000,mvUsd:1100000,contractExpiry:null,lastSeason:"2025",valuationAsOf:asOf,
}));
const published = (entries=records, day=priorDay, season=2026)=>({
  season,source:"dcaribou/transfermarkt-datasets",checkedAt:day,historyCheckedAt:day,eurToUsd:1.1,
  count:entries.length,dated:entries.filter(e=>e.valuationAsOf).length,entries,
});
const prior = published();
const players = records.map((row,i)=>({n:row.name,t:i<10?"LAFC":"CLB",sportecId:"MLS-OBJ-"+i}));
const cache = (store,list=players,season=2026)=>{
  const current = {season,players:list.map(p=>({...p}))};
  applyMarketValues(current,store);
  return current;
};
test("a one-third summary truncation fails even when the remaining estimates date cleanly",()=>{
  const subset = records.filter((_,i)=>i%3!==0);
  const before = structuredClone(prior);
  assert.throws(()=>acceptMarketDownload(prior,subset,today,2026,1.1),/prior provider IDs/);
  assert.deepEqual(prior,before);
  assert.throws(()=>assertPublishedMarket(cache(published(subset)),published(subset),cache(prior),prior),/prior provider IDs/);
});
test("padding with new IDs does not conceal disappearance of a club cohort",()=>{
  const large = published([...records,...Array.from({length:30},(_,i)=>({
    ...records[0],club:"FC Dallas",playerId:"44"+i,
  }))]);
  const padded = [...large.entries.slice(4),...large.entries.slice(0,4).map(e=>({
    ...e,club:"FC Dallas",playerId:"88"+e.playerId,
  }))];
  assert.throws(()=>acceptMarketDownload(large,padded,today,2026,1.1),/coverage fell for Los Angeles/);
});
test("partial valuation history retains an unchanged specific value's original date, not today's check date",()=>{
  const summary = fromCsv(Buffer.from([
    "name,current_club_domestic_competition_id,market_value_in_eur,current_club_name,player_id",
    ...records.map(r=>[r.name,"MLS1",r.mvEur,r.club,r.playerId].join(",")),
  ].join("\n")));
  const history = (rows)=>Buffer.from(["player_id,date,market_value_in_eur",
    ...rows.map(r=>[r.playerId,asOf,r.mvEur].join(","))].join("\n"));
  const nearlyComplete = withValuationDates(summary,history(records.slice(1)),today);
  const next = acceptMarketDownload(prior,nearlyComplete,today,2026,1.1);
  assert.equal(next.entries[0].valuationAsOf,asOf);
  assert.equal(next.checkedAt,today);
  const sparse = withValuationDates(summary,history(records.slice(6)),today);
  assert.throws(()=>acceptMarketDownload(prior,sparse,today,2026,1.1),/Partial Transfermarkt valuation history/);
  nearlyComplete[0].mvEur++;
  assert.throws(()=>acceptMarketDownload(prior,nearlyComplete,today,2026,1.1),/lost the last verified date/);
});
test("publication cannot drop a continuing same-club match even with credible raw counts",()=>{
  const next = acceptMarketDownload(prior,records.slice(1),today,2026,1.1);
  assert.throws(()=>assertPublishedMarket(cache(next),next,cache(prior),prior),/Lost a matched Transfermarkt estimate/);
  const stale = cache(prior);
  stale.players[0].mv = 0;
  assert.throws(()=>assertPublishedMarket(stale,prior,cache(prior),prior),/does not match the verified store/);
});
test("a sourced new value, transferred or departed player, and deliberate season rollover remain valid",()=>{
  const updated = records.map((r,i)=>i===0?{...r,mvEur:900000,mvUsd:990000,valuationAsOf:"2026-12-01"}:r);
  const next = acceptMarketDownload(prior,updated,today,2026,1.1);
  assert.doesNotThrow(()=>assertPublishedMarket(cache(next),next,cache(prior),prior));
  for (const player of [{...players[0],t:"ATL"},{...players[0],departed:true}]) {
    const moved = cache(next,[player,...players.slice(1)]);
    assert.equal(moved.players[0].mv,0);
    assert.doesNotThrow(()=>assertPublishedMarket(moved,next,cache(prior),prior));
  }
  const newSeason = acceptMarketDownload(prior,records.slice(10),today,"2027-sprint",1.1);
  assert.doesNotThrow(()=>assertPublishedMarket(cache(newSeason,players,"2027-sprint"),newSeason,cache(prior),prior));
});
