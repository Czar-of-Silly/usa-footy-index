const test=require("node:test");
const assert=require("node:assert/strict");
const edition={
  season:2026,currentSeason:2026,generated:"2026-12-06T19:03:51Z",now:Date.parse("2026-12-07T18:00Z")
};
const story={season:2026,created:edition.generated,kicker:"Stat race",headline:"Verified story",status:"approved",editorialSource:"verified-data"};
test("a late editorial response never replaces an already visible team-grade lead",async()=>{
  const {HOME_LEAD_WAIT_MS,settleHomeLead,freshHomeArticles}=await import("../src/data/home-editorial.mjs");
  assert.equal(HOME_LEAD_WAIT_MS,600);
  assert.equal(settleHomeLead(null,{...edition,rows:null}),null);
  const fallback=settleHomeLead(null,{...edition,rows:null,timedOut:true});
  assert.deepEqual(fallback,{season:2026,article:null});
  assert.strictEqual(settleHomeLead(fallback,{...edition,rows:[story]}),fallback);
  assert.deepEqual(freshHomeArticles([story],edition),[story]);
});
test("an on-time verified story can lead without being removed by later changes",async()=>{
  const {settleHomeLead}=await import("../src/data/home-editorial.mjs");
  const lead=settleHomeLead(null,{...edition,rows:[story]});
  assert.strictEqual(lead.article,story);
  assert.strictEqual(settleHomeLead(lead,{...edition,rows:[]}),lead);
  assert.strictEqual(settleHomeLead(lead,{...edition,rows:[{...story,headline:"Later"}]}),lead);
});
test("empty, invalid, stale or wrong-season stories fall back without waiting for a missing archive feed",async()=>{
  const {settleHomeLead,freshHomeArticles}=await import("../src/data/home-editorial.mjs");
  const invalid=[null,{...story,headline:" "},{...story,kicker:{}},{...story,body:{}},{...story,status:"draft"},
    {...story,editorialSource:"unsourced"},{...story,season:2025},{...story,created:"2026-11-15T12:00Z"},{...story,created:"2026-12-08T00:00Z"}];
  assert.deepEqual(freshHomeArticles(invalid,edition),[]);
  assert.deepEqual(settleHomeLead(null,{...edition,rows:invalid}),{season:2026,article:null});
  assert.deepEqual(settleHomeLead(null,{...edition,rows:null,season:2025}),{season:2025,article:null});
  const archived=settleHomeLead(null,{...edition,rows:null,season:2025});
  assert.strictEqual(settleHomeLead(archived,{...edition,rows:[story]}).article,story);
});
