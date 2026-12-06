const { test } = require("node:test");
const assert = require("node:assert/strict");
const { players } = require("../public/data/mls-cache.json");
const methods = import("../src/ui/assist-leaders.mjs");

test("the 2026 season's three assist leaders are all named in the wire", async () => {
  const { assistLeaders, assistWire } = await methods;
  const leaders = assistLeaders(players.map(p=>({ name:p.n, assists:p.assistSrc==="unknown"?null:p.as })));
  assert.equal(leaders.value, 13);
  assert.deepEqual(leaders.leaders.map(p=>p.name), ["Albert Rusnák","Cristian Espinoza","Evander"]);
  assert.equal(assistWire(leaders), "PRIMARY ASSISTS: 3-WAY TIE AT 13 · ALBERT RUSNÁK / CRISTIAN ESPINOZA / EVANDER");
});

test("only recorded integer totals count, including players not eligible for a grade", async () => {
  const { assistLeaders, assistWire } = await methods;
  const best = { name:"Small Sample", assists:4, rated:false };
  const leaders = assistLeaders([{ name:"Unknown", assists:null },{ name:"Not recorded as a number", assists:"99" },{ name:"Other", assists:3, rated:true },best]);
  assert.deepEqual(leaders,{value:4,leaders:[best]});
  assert.equal(assistWire(leaders), "PRIMARY ASSISTS: SMALL SAMPLE 4");
});

test("unavailable totals and recorded zeros remain distinct and never produce a phantom leader", async () => {
  const { assistLeaders, assistWire } = await methods;
  const unavailable = assistLeaders([{ name:"Unknown", assists:null }, {name:"Malformed", assists:-1}]);
  const zero = assistLeaders([{ name:"Recorded", assists:0 }]);
  assert.deepEqual(unavailable,{value:null,leaders:[]});
  assert.deepEqual(zero,{value:0,leaders:[]});
  assert.equal(assistWire(unavailable),null);
  assert.equal(assistWire(zero),null);
});
