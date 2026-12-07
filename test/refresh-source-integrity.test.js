const {test}=require("node:test"), assert=require("node:assert/strict");
const {assertRefreshSources}=require("../src/data/refresh-source-integrity.js");
const {seasonConfig}=require("../src/season/catalog.js");
const {applySalaryGuide}=require("../src/data/salary-identity.js");
const {clubSeasonStats}=require("../src/data/club-season.js");
// A fixed subset of accepted Dec. 7 records; scheduled feed updates cannot change the fixture.
const {cache,guide,stats,roster}=require("./fixtures/refresh-source-evidence.json");
const season=seasonConfig(2026);
const proof={previous:cache,priorGuide:guide,guide,stats,roster,season};
const verify=(candidate,options)=>assertRefreshSources(candidate,{...proof,...options});

test("the published source files and verified snapshot reconcile without modification",()=>{
  assert.doesNotThrow(()=>verify(cache));
});

test("same-season ESPN stats cannot silently replace documented MLS match minutes",()=>{
  const weakened=structuredClone(cache);
  let count=0;
  for(const player of weakened.players) for(const log of player.matchLog||[]) {
    if(log.source!=="MLS" || !Number.isInteger(log.mins)) continue;
    count++;log.mins=null;log.source="ESPN";delete log.matchId;
  }
  assert.equal(count,4);
  assert.throws(()=>verify(weakened),new RegExp("Official match-minute evidence disappeared for "+count));
  const corrected=structuredClone(cache);
  const log=corrected.players.flatMap(p=>p.matchLog||[]).find(row=>row.source==="MLS"&&row.mins>0);
  log.mins--;
  assert.doesNotThrow(()=>verify(corrected),"a value correction retains the exact documented identity");
});

test("a source-truncated and correctly rejoined same-date MLSPA guide is refused",()=>{
  const shortened={...guide,players:guide.players.filter((_,i)=>i!==1)};
  shortened.playerCount=shortened.players.length;
  const candidate=structuredClone(cache);
  const result=applySalaryGuide(candidate,shortened,roster);
  assert.ok(result.matched<cache.players.filter(p=>p.guaranteedComp>0).length);
  assert.throws(()=>verify(candidate,{guide:shortened}),/Same-date MLSPA guide lost .*source rows/);
  const newer={...shortened,asOfDate:"October 10, 2026"};
  applySalaryGuide(candidate,newer,roster);
  assert.doesNotThrow(()=>verify(candidate,{guide:newer}),"the gate compares source row identity only within one dated edition");
});

test("prior same-club salary matches cannot vanish despite an unchanged guide",()=>{
  const someone=cache.players.find(p=>p.guaranteedComp>0 && roster.players.some(r=>r.sportecId===p.sportecId));
  const revised={...roster,players:roster.players.map(r=>r.sportecId===someone.sportecId?{...r,clubAbbr:"OTHER"}:r)};
  const candidate=structuredClone(cache);
  applySalaryGuide(candidate,guide,revised);
  assert.throws(()=>verify(candidate,{roster:revised}),/Same-date MLSPA guide lost 1 prior matched salaries/);
});

test("a salaried record missing entirely is not accepted as a verified club move",()=>{
  // This player had no prior recorded minutes in the small regression input.
  const baseline={...cache,players:cache.players.map((p,i)=>i===0?{...p,matchLog:[]}:p)};
  const candidate={...cache,players:cache.players.slice(1)};
  assert.throws(()=>verify(candidate,{previous:baseline}),/lost 1 prior matched salaries/);
});

test("missing verified Rafael Navarro Colorado stint cannot pass with his 19-goal season intact",()=>{
  const player=cache.players.find(p=>p.sportecId==="MLS-OBJ-000397");
  const stint=cache.clubSeasonStats.clubs.COL.find(r=>r.id===player.sportecId);
  assert.deepEqual([stint.g,stint.a,player.g],[10,3,19]);
  const weakStats={...stats,scoringStints:{...stats.scoringStints,
    [player.sportecId]:stats.scoringStints[player.sportecId].filter(r=>r.team_id!=="MLS-CLU-00000J")}};
  const candidate={...cache,clubSeasonStats:clubSeasonStats(weakStats,roster,season.id,season.providers.opta.year)};
  assert.throws(()=>verify(candidate,{stats:weakStats}),/Verified Opta club stints disappeared .*COL\|MLS-OBJ-000397/);
  assert.throws(()=>verify(candidate),/Verified Opta club stints disappeared/);
  assert.throws(()=>verify(candidate,{stats:weakStats,previous:null}),/Verified club stints do not reconcile.*Rafael Navarro/);
  assert.doesNotThrow(()=>verify(cache,{previous:{...cache,season:2025,players:[]}}),"a deliberate season rollover does not borrow old identity coverage");
});
