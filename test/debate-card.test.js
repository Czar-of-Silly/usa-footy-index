const test=require("node:test"), assert=require("node:assert/strict");
async function record(players,opts={}) {
  return (await import("../src/cards/who-starts.mjs")).whoStartsRecord(players,{season:2026,...opts});
}
const player=(id,props={})=>({id,name:`Player ${id}`,position:"offense",mins:970,rated:true,overall:83,recordedGoals:4,officialXg:3.8,rosterConfirmed:true,teamName:"MLS Club",...props});

test("requires exactly two distinct same-season players in a known single position group", async()=>{
  assert.equal((await record([player(1)])).state,"select");
  assert.equal((await record([player(1),player("1")])).state,"select");
  assert.equal((await record([player(1),player(2),player(3)])).state,"select");
  assert.equal((await record([player(1),player(2,{position:"unknown"})])).state,"position");
  assert.equal((await record([player(1),player(2,{position:"GK"})])).state,"position");
  assert.equal((await record([player(1),player(2,{comparisonSeason:2025})])).state,"season");
  assert.equal((await record([player(1),player(2,{position:"FW"})])).position,"Forward");
});

test("shows original product grade and minutes, measured zero and exact season/date, with no winner", async()=>{
  const r=await record([player(1,{recordedGoals:0,officialXg:0,mins:380}),player(2)],{generated:"2026-12-09T02:00:00Z"});
  assert.deepEqual(r.players.map(p=>[p.grade,p.mins,p.provisional]),[[83,"380",true],[83,"970",false]]);
  assert.equal(r.season,"2026");
  assert.equal(r.asOf,"Dec 8, 2026");
  assert.deepEqual(r.metrics.map(m=>[m.label,m.display]),[["Goals",["0","4"]],["Expected goals",["0.0","3.8"]]]);
  assert.equal(r.winner,undefined);
});

test("withholds fabricated goals, malformed values and archive Opta placeholders", async()=>{
  const missing=await record([player(1,{recordedGoals:null,goals:0,officialXg:-3,mins:null}),player(2)]);
  assert.deepEqual(missing.metrics,[]);
  assert.equal(missing.players[0].grade,null);
  assert.equal(missing.players[0].mins,null);
  const archive=await record([player(1),player(2)],{season:2025,archive:true});
  assert.deepEqual(archive.metrics.map(m=>m.label),["Goals"]);
});

test("compares passing only on the same provider and falls back to a verified metric for both",async()=>{
  const one=player(1,{position:"MF",chances:21,passComp:84.6,passSource:"ASA",sca:31});
  const two=player(2,{position:"midfield",chances:18,passComp:81.3,passSource:"MLS (Opta)",sca:22});
  assert.deepEqual((await record([one,two])).metrics.map(m=>m.label),["Chances","Shots assisted"]);
  two.passSource="ASA";
  const same=await record([one,two]);
  assert.deepEqual(same.metrics[1],{label:"Pass completion",source:"ASA",values:[84.6,81.3],display:["84.6%","81.3%"]});
});

test("shows recorded goalie stats and does not assume a current club for departed or unconfirmed players",async()=>{
  const one=player(1,{position:"GK",saves:44,cleanSheets:0,departed:true});
  const two=player(2,{position:"goalkeeper",saves:87,cleanSheets:9,rosterConfirmed:false});
  const r=await record([one,two]);
  assert.deepEqual(r.metrics.map(m=>m.label),["Saves","Clean sheets"]);
  assert.deepEqual(r.players.map(p=>p.team),["Last MLS club: MLS Club","Club unconfirmed"]);
});

test("renders a landscape PNG canvas with honest stats and an accurate game-day prompt",async()=>{
  const {buildSync}=require("esbuild");
  const {runInNewContext}=require("node:vm");
  const card=await record([player(1),player(2,{recordedGoals:8,mins:380,officialXg:7.5})],{generated:"2026-12-09T02:00:00Z"});
  const {outputFiles}=buildSync({entryPoints:["src/components/who-starts.jsx"],bundle:true,format:"cjs",write:false});
  const texts=[],canvas={getContext:()=>context};
  const context=new Proxy({fillText:text=>texts.push(text),measureText:text=>({width:String(text).length*6})},{get(o,k){return o[k]??(()=>{});}});
  const mod={exports:{}};
  runInNewContext(outputFiles[0].text,{module:mod,exports:mod.exports,window:{},React:{},document:{fonts:{load:async()=>[],ready:Promise.resolve()},createElement:t=>{assert.equal(t,"canvas");return canvas;}}});
  assert.equal(await mod.exports.debateCanvas(card),canvas);
  assert.deepEqual([canvas.width,canvas.height],[1200,630]);
  for(const word of ["Who starts?","Player 1","Player 2","Provisional Index grade","MLS (Opta)","Snapshot Dec 8, 2026 ET","7.5"])assert.ok(texts.some(t=>String(t).includes(word)),word);
});
