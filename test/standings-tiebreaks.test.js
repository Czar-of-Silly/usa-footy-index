const {test}=require("node:test");
const assert=require("node:assert/strict");
const {rankMlsStandings,standingsRankMap}=require("../src/analytics/standings.js");
const live=require("../public/data/mls-cache-2026.json").standings;
test("2026 equal points favor wins before goal difference, including the official Eastern seeds",()=>{
 const ranks=standingsRankMap(live);
 for(const [above,below] of [["ORL","CIN"],["NE","DAL"],["CLB","LAFC"],["RBNY","NYC"],["SKC","MTL"]])
   assert.ok(ranks.get(above)<ranks.get(below));
 const east=standingsRankMap(live.filter(r=>r.conf==="Eastern"));
 assert.deepEqual([east.get("ORL"),east.get("CIN")],[8,9]);
});
test("goal difference and goals scored resolve ties; missing deeper criteria stay unresolved",()=>{
 const rows=[{team:"A",pts:50,w:12,gf:23,ga:20},{team:"B",pts:50,w:12,gf:24,ga:20},
 {team:"C",pts:50,w:12,gf:26,ga:22},{team:"D",pts:50,w:12,gf:26,ga:22}];
 assert.deepEqual(rankMlsStandings(rows).map(r=>[r.team,r.rank,r.rankUnresolved]),
   [["C",1,true],["D",1,true],["B",3,false],["A",4,false]]);
 assert.deepEqual(Object.fromEntries(standingsRankMap(rows)),{B:3,A:4});
 rows.push({team:"E",pts:50,w:null,gf:1,ga:0});
 assert.ok(rankMlsStandings(rows).every(r=>r.rank===1&&r.rankUnresolved));
});
test("verified league rank is retained for complete single-table data",()=>{
 const rows=[{team:"A",pts:33,leagueRank:10},{team:"B",pts:33,leagueRank:9}];
 assert.deepEqual(Object.fromEntries(standingsRankMap(rows,{table:"single-table"})),{B:9,A:10});
});
