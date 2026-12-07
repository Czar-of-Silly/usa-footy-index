const test=require("node:test");
const assert=require("node:assert/strict");

test("shared links retain exact verified player selection and season",async()=>{
  const [r,urls,archive,sharing]=await Promise.all([import("../src/routing/social-routes.mjs"),import("../src/routing/routes.mjs"),import("../src/analytics/archive.mjs"),import("../src/cards/social-share.mjs")]);
  const a={id:"player-a",name:"Rafael Navarro",team:"COL",rated:true},b={id:"player-b",name:"Denis Bouanga",team:"LAFC",rated:true},u={id:"unrated",name:"Unrated",team:"CLB",rated:false};
  const idx=urls.playerSlugIndex([a,b,u]);
  const pair=r.comparePath([a,b],idx);
  assert.equal(pair,"/compare?players=rafael-navarro,denis-bouanga");
  assert.equal(sharing.publicShareUrl(archive.withSeason(pair,2026,{current:null})),"https://usfootyindex.com/compare?players=rafael-navarro,denis-bouanga&season=2026");
  assert.equal(sharing.publicShareUrl(archive.withSeason(r.verifiedPlayerPath(a,idx),2024,{current:null})),"https://usfootyindex.com/players/rafael-navarro?season=2024");
  assert.deepEqual(r.resolveCompareSelection("denis-bouanga,denis-bouanga,unrated,rafael-navarro,missing",idx),[b,a]);
  assert.deepEqual(r.resolveCompareSelection(null,idx),[]);
  assert.equal(r.comparePath([a,a],idx),null);
  assert.equal(r.comparePath([a,{id:"missing"}],idx),null);
  const ambiguous=urls.playerSlugIndex([a,{...a,id:"other"}]);
  assert.equal(r.verifiedPlayerPath({id:"other"},ambiguous),null);
});

test("shared Power Rankings filter must belong to the selected season",async()=>{
  const r=await import("../src/routing/social-routes.mjs");
  const conferences=[["All","All"],"Eastern","Western"];
  assert.equal(r.listedPowerGroup("Western",conferences),"Western");
  assert.equal(r.listedPowerGroup("Invented",conferences),"All");
  assert.equal(r.powerSharePath("Western"),"/power-rankings?group=Western");
  assert.equal(r.powerSharePath("All"),"/power-rankings");
});
