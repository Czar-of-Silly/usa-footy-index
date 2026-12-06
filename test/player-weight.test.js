const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { validatePlayer } = require("../src/grading/prepare-player.mjs");

test("unknown weights stay unknown in current and archived profiles", () => {
  for (const opts of [{}, {archive:true}]) {
    for (const wt of [null, undefined, 0, "", "0", false, NaN, Infinity, -1, 220]) {
      assert.equal(validatePlayer({n:"Player",t:"CLB",wt}, opts).wt, null);
    }
  }
});

test("official metric weights are retained, not clamped or converted early", () => {
  for (const wt of [52,54,67,76,102,110.5]) {
    assert.equal(validatePlayer({n:"Player",t:"CLB",wt}).wt,wt);
  }
  assert.equal(Math.round(validatePlayer({n:"Leo Messi",t:"MIA",wt:67}).wt*2.205),148);
  assert.equal(Math.round(validatePlayer({n:"Maxi Moralez",t:"NYC",wt:52}).wt*2.205),115);
});

test("every published cache preserves valid sourced weights and leaves blanks blank", () => {
  for (const year of [2024,2025,2026]) {
    const rows=JSON.parse(fs.readFileSync(`public/data/mls-cache-${year}.json`,"utf8")).players;
    for (const p of rows) {
      const r=validatePlayer(p,{archive:year!==2026});
      assert.equal(r.wt,p.wt>0?p.wt:null,`${year} ${p.n}`);
    }
  }
});

test("ESPN is a labeled, identity-only fallback and never overrides a known MLS weight", () => {
  const {espnPoundsToKg,indexRosterWeights,publishedRosterWeight}=require("../src/data/roster-weight.js");
  const weights=indexRosterWeights([{espnId:"10",wt:espnPoundsToKg(168)},{espnId:"20",wt:70},{espnId:"20",wt:75}]);
  assert.deepEqual(publishedRosterWeight(52,"10",weights),{wt:52,wtSource:"MLS"});
  assert.deepEqual(publishedRosterWeight(null,"10",weights),{wt:76.2,wtSource:"ESPN"});
  assert.deepEqual(publishedRosterWeight(0,"20",weights),{wt:null,wtSource:null});
  assert.deepEqual(publishedRosterWeight(null,null,weights),{wt:null,wtSource:null});
  assert.equal(espnPoundsToKg(0),null);
  assert.equal(Math.round(espnPoundsToKg(168)*2.20462262),168);
});
