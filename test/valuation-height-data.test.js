const assert=require("node:assert/strict");
const {test}=require("node:test");
const {withValuationDates}=require("../fetch-market-values.js");
const {applyMarketValues,validDate}=require("../src/data/market-values.js");
const {espnInchesToCm,indexRosterHeights,publishedRosterHeight}=require("../src/data/roster-height.js");
test("dates require newest exact ID and amount, not a pickup date or conflicting source row",()=>{
 const entries=["1","2","3","4","5"].map(playerId=>({playerId,mvEur:10}));
 const history=Buffer.from("player_id,date,market_value_in_eur\n1,2026-06-12,10\n1,2026-06-01,20\n2,2026-06-12,9\n2,2026-06-01,10\n3,2026-06-12,10\n3,2026-06-12,11\n4,2026-04-31,10\n5,2027-06-12,10\n");
 assert.deepEqual(withValuationDates(entries,history,"2026-12-06").map(x=>x.valuationAsOf),["2026-06-12",null,null,null,null]);
 assert.equal(validDate("2026-04-31"),null);
 const players=[{n:"Alexey Miranchuk",t:"ATL",sportecId:"MLS-OBJ-0007SK",mvAsOf:"2026-12-06"}];
 const store={asOf:"2026-12-06",entries:[{name:"Aleksey Miranchuk",club:"Atlanta United Football Club",mvUsd:11}]};
 assert.equal(applyMarketValues({players},store,Date.parse("2026-12-06")),1);
 assert.equal(players[0].mv,11);assert.equal(players[0].mvAsOf,undefined);
 players[0].sportecId="wrong";assert.equal(applyMarketValues({players},store,Date.parse("2026-12-06")),0);
});
test("height fallback requires verified athlete ID; conflicts and impossible units stay blank",()=>{
 const m=indexRosterHeights([{espnId:"a",ht:espnInchesToCm(75)},{espnId:"b",ht:180},{espnId:"b",ht:185}]);
 assert.deepEqual(publishedRosterHeight(193,"a",m),{ht:193,htSource:"MLS"});
 assert.deepEqual(publishedRosterHeight(0,"a",m),{ht:191,htSource:"ESPN"});
 assert.deepEqual(publishedRosterHeight(null,"b",m),{ht:null,htSource:null});
 assert.deepEqual(publishedRosterHeight(null,null,m),{ht:null,htSource:null});
 assert.equal(espnInchesToCm(183),null);
});
