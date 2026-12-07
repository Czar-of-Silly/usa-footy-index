const {test} = require("node:test"), assert = require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {assertAsaCoverage, assertPreservedResults, assertResultsAndForm, refreshHash, refreshRevision, advancedCoverageFloors}=require("../src/data/refresh-integrity");
const {validateRefreshBundle}=require("../validate-refresh-bundle");
const person = i => ({sportecId:"S"+i,ids:{asa:"A"+i},m:90,xg:0,totalGA:0,gs:0,gp:0,gdr:0,gdf:0,gi:0,
  asaPassPct:0,asaXPassPct:0,passAboveExp:0});

test("a truncated ASA identity or xG cohort cannot hide G+/xPass coverage regression",()=>{
  const all=Array.from({length:20},(_,i)=>person(i));
  const previous={season:2026,players:all};
  const candidate={season:2026,players:all.map((p,i)=>i<3?{...p,ids:{},xg:null,m:0}:p)};
  assert.throws(()=>assertAsaCoverage(candidate,previous),/17\/20 previously covered/);
  const departed={...candidate,players:candidate.players.map((p,i)=>i<3?{...p,departed:true}:p)};
  assert.equal(assertAsaCoverage(departed,previous).goalsAdded.comparable,17);
  assert.equal(assertAsaCoverage({...candidate,season:"2027-sprint"},previous).xPass.comparable,0);
});

test("the first fixtures still require observed advanced stats; full-season coverage floors stay in place",()=>{
  assert.throws(()=>advancedCoverageFloors(0),/No verified fixtures/);
  assert.deepEqual(advancedCoverageFloors(3),{minXG:18,minOpta:24});
  assert.deepEqual(advancedCoverageFloors(30),{minXG:180,minOpta:200});
  assert.deepEqual(advancedCoverageFloors(510),{minXG:300,minOpta:200});
});

test("verified zeros count, but missing component or passes-over-expected does not",()=>{
  const all=Array.from({length:5},(_,i)=>person(i));
  assert.equal(assertAsaCoverage({players:all}).goalsAdded.count,5);
  assert.throws(()=>assertAsaCoverage({players:all.map(p=>({...p,gdr:null}))}),/goalsAdded source coverage regressed/);
  assert.throws(()=>assertAsaCoverage({players:all.map(p=>({...p,passAboveExp:null}))}),/xPass source coverage regressed/);
});

function base(n=5) {
  const generated="2026-12-06T18:00Z";
  const standings=[{team:"NE",w:n,d:0,l:0,pts:n*3,gf:n,ga:0},{team:"CLB",w:0,d:0,l:n,pts:0,gf:0,ga:n}];
  const results=Array.from({length:n},(_,i)=>({id:String(i+1),date:"2026-03-0"+(i+1)+"T18:00Z",home:"NE",away:"CLB",homeScore:1,awayScore:0}));
  const clubs=Object.fromEntries(n<5?[]:standings.map(s=>[s.team,{...s,last5:results.map(({id,date})=>({id,date,result:s.team==="NE"?"W":"L"}))}]));
  const cache={season:2026,generated,coverageRevisionAt:"2026-12-06T18:30Z",players:[person(1)],standings,
    clubSeasonStats:{season:2026,clubs:{NE:[{games:n}],CLB:[{games:n}]}}};
  cache.sourceCoverage={asa:assertAsaCoverage(cache)};
  return {cache,ledger:{season:2026,competition:"regular-season",dataAsOf:generated,results},form:{season:2026,dataAsOf:generated,clubs}};
}

test("results and form are coupled to current standings and exact fixture identity",()=>{
  const {cache,ledger,form}=base();
  assert.doesNotThrow(()=>assertResultsAndForm(cache,ledger,form));
  const early=base(3);
  assert.doesNotThrow(()=>assertResultsAndForm(early.cache,early.ledger,early.form));
  assert.throws(()=>assertResultsAndForm(cache,ledger,{...form,dataAsOf:"old"}),/snapshot/);
  assert.throws(()=>assertResultsAndForm(cache,ledger,{...form,clubs:{}}),/exactly the clubs/);
  const swapped=structuredClone(form);
  swapped.clubs.NE.last5[0].id="42";
  assert.throws(()=>assertResultsAndForm(cache,ledger,swapped),/verified fixtures/);
  assert.throws(()=>assertResultsAndForm(cache,{...ledger,results:ledger.results.slice(1)},form),/reconcile/);
  assert.throws(()=>assertPreservedResults(ledger,{results:ledger.results.slice(1)},2026),/lost or changed/);
  assert.doesNotThrow(()=>assertPreservedResults(null,ledger,"2027-sprint"));
});

test("strict publication gate requires the exact post-market input snapshot and all current derivatives", t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"usfi-publish-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const write=(name,obj)=>fs.writeFileSync(path.join(dir,name+".json"),JSON.stringify(obj));
  const {cache,ledger,form}=base();
  const ask={season:2026,dataAsOf:cache.generated,dataRevision:refreshRevision(cache),inputHash:refreshHash(cache),players:[[]]};
  write("mls-cache",cache);write("mls-cache-2026",cache);write("ask-context",ask);write("regular-season-results-2026",ledger);
  write("team-form-2026",form);write("routes",{season:2026,generated:cache.generated,players:{p:{}},teams:{NE:{},CLB:{}}});
  const rank=[{season:2026,date:refreshRevision(cache),ratingMethod:null,power:{NE:1,CLB:2}}];
  write("rank-history",rank);write("rank-history-2026",rank);
  assert.equal(validateRefreshBundle(dir),2026);
  write("ask-context",{...ask,dataRevision:cache.generated});
  assert.throws(()=>validateRefreshBundle(dir),/Ask USFI context is stale/);
  write("ask-context",ask);
  cache.players[0].mv=123;
  write("mls-cache",cache);
  assert.throws(()=>validateRefreshBundle(dir),/tagged caches do not match/);
  write("mls-cache-2026",cache);
  assert.throws(()=>validateRefreshBundle(dir),/Ask USFI context is stale/);
  write("ask-context",{...ask,inputHash:refreshHash(cache)});
  write("rank-history-2026",[]);
  assert.throws(()=>validateRefreshBundle(dir),/ranking histories do not match/);
  write("rank-history-2026",rank);
  fs.unlinkSync(path.join(dir,"team-form-2026.json"));
  assert.throws(()=>validateRefreshBundle(dir),/team-form-2026/);
});
