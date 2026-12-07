const test = require("node:test");
const assert = require("node:assert/strict");

const load = import("../src/data/player-watchlist.mjs");
const oldTime="2026-12-05T11:00:00Z", newTime="2026-12-06T11:00:00Z";
const player=(o={})=>({name:"Sample Player",ids:{asa:"abc123",opta:"111111"},sportecId:"MLS-OBJ-000ABC",
  team:"CLB",teamName:"Columbus Crew",rosterConfirmed:true,rated:true,mins:900,overall:71,...o});
const cache=(generated=oldTime,season=2026,ratingMethod="verified-coverage-v1")=>({season,generated,ratingMethod});
const save=(p,season,index,a)=>{const {canSave,name,keys}=a.watchlistSelection(p,[],index,season);assert.equal(canSave,true);return [{id:keys[0],keys,name,point:null}];};

test("watchlist uses provider identities across a club move and keeps only comparable grade changes",async()=>{
  const a=await load,p=player(),old=a.watchlistIndex([p],2026);
  let saved=a.advanceWatchlist(save(p,2026,old,a),old,cache(),2026);
  const moved=player({team:"SEA",teamName:"Seattle Sounders",overall:74}), latest=a.watchlistIndex([moved],2026);
  const after=a.watchlistRows(saved,latest,cache(newTime),2026)[0];
  assert.equal(after.club,"Seattle Sounders");
  assert.equal(after.delta,3);
  assert.equal(after.grade,74);
  saved=a.advanceWatchlist(saved,latest,cache(newTime),2026);
  const reloaded=a.decodeWatchlist(a.encodeWatchlist(saved));
  assert.equal(a.watchlistRows(reloaded,latest,cache(newTime),2026)[0].delta,3);
  assert.equal(a.watchlistSelection(moved,reloaded,latest,2026).entry.id,"asa:abc123");
  assert.equal(a.watchlistSelection({...moved,similarity:99},reloaded,latest,2026).entry.id,"asa:abc123");
  assert.equal(a.advanceWatchlist(reloaded,latest,cache(newTime),2026),reloaded);
});

test("a grade delta is hidden for provisional ratings, older snapshots, the same refresh, and a method change",async()=>{
  const a=await load,p=player(),old=a.watchlistIndex([p],2026);
  const saved=a.advanceWatchlist(save(p,2026,old,a),old,cache(),2026);
  const changed=player({overall:80}), latest=a.watchlistIndex([changed],2026);
  assert.equal(a.watchlistRows(saved,latest,cache(),2026)[0].delta,null);
  assert.equal(a.watchlistRows(saved,latest,cache("2026-12-04T11:00:00Z"),2026)[0].delta,null);
  assert.equal(a.watchlistRows(saved,latest,cache(newTime,2026,"next-method"),2026)[0].delta,null);
  const provisional=a.watchlistRows(saved,a.watchlistIndex([player({mins:400})],2026),cache(newTime),2026)[0];
  assert.equal(provisional.delta,null);
  assert.equal(provisional.provisional,true);
  assert.equal(provisional.grade,71);
  assert.equal(a.watchlistRows(saved,a.watchlistIndex([player({overall:0})],2026),cache(newTime),2026)[0].grade,0);
});

test("departed or unresolved players stay saved without a misleading affiliation or change",async()=>{
  const a=await load,p=player(),old=a.watchlistIndex([p],2026);
  const saved=a.advanceWatchlist(save(p,2026,old,a),old,cache(),2026);
  const departed=player({overall:75,departed:true});
  const row=a.watchlistRows(saved,a.watchlistIndex([departed],2026),cache(newTime),2026)[0];
  assert.equal(row.club,null);
  assert.equal(row.grade,75);
  assert.equal(row.delta,null);
  assert.equal(row.departed,true);
  const empty=a.watchlistIndex([],2026), unseen=a.advanceWatchlist(saved,empty,cache(newTime),2026);
  const missing=a.watchlistRows(unseen,empty,cache(newTime),2026)[0];
  assert.equal(missing.name,p.name);
  assert.equal(missing.grade,null);
  assert.equal(missing.club,null);
  assert.equal(a.watchlistRows(unseen,old,cache("2026-12-07T11:00:00Z"),2026)[0].delta,null);
});

test("stable ASA follows seasons; season-scoped aliases never infer a cross-season identity",async()=>{
  const a=await load,p=player(),old=a.watchlistIndex([p],2026);
  const saved=a.advanceWatchlist(save(p,2026,old,a),old,cache(),2026);
  const overlap=player({sportecId:"MLS-OBJ-001ABC",ids:{asa:"abc123",opta:"222222"},overall:77});
  const y27=a.watchlistRows(saved,a.watchlistIndex([overlap],2027),cache("2027-03-01T11:00:00Z",2027),2027)[0];
  assert.equal(y27.player,overlap);
  assert.equal(y27.delta,null);
  const noAsa=player({ids:{opta:"111111"}}),idx=a.watchlistIndex([noAsa],2026);
  const local=save(noAsa,2026,idx,a);
  assert.equal(a.watchlistRows(local,a.watchlistIndex([noAsa],2027),cache("2027-03-01T11:00:00Z",2027),2027)[0].player,null);
});

test("same names, conflicting IDs, and duplicated provider IDs cannot display someone else",async()=>{
  const a=await load,p=player(),old=a.watchlistIndex([p],2026);
  const saved=save(p,2026,old,a);
  const conflict=player({ids:{asa:"someone-else",opta:"111111"}});
  assert.equal(a.watchlistRows(saved,a.watchlistIndex([conflict],2026),cache(),2026)[0].player,null);
  const sameName=player({ids:{asa:"another",opta:"222222"},sportecId:"MLS-OBJ-999XXX"});
  assert.equal(a.watchlistRows(saved,a.watchlistIndex([sameName],2026),cache(),2026)[0].player,null);
  const duplicate=player({name:"A different person"});
  const both=a.watchlistIndex([p,duplicate],2026);
  assert.equal(a.watchlistRows(saved,both,cache(),2026)[0].player,null);
  assert.equal(a.watchlistSelection(p,[],both,2026).canSave,false);
  assert.equal(a.watchlistSelection({name:p.name},[],old,2026).canSave,false);
});

test("bad storage is ignored and local keys are retained without stale club fields",async()=>{
  const a=await load;
  assert.deepEqual(a.decodeWatchlist("}"),[]);
  assert.deepEqual(a.decodeWatchlist('{"v":8,"entries":[]}'),[]);
  assert.deepEqual(a.decodeWatchlist('{"v":1,"entries":[{"keys":["__proto__"],"id":"__proto__","name":"X"}]}'),[]);
  const p=player(),old=a.watchlistIndex([p],2026);
  const saved=save(p,2026,old,a);
  const missing=a.advanceWatchlist(saved,a.watchlistIndex([],2026),cache(newTime),2026);
  assert.deepEqual(missing[0].keys,saved[0].keys);
  assert.equal(Object.hasOwn(missing[0],"club"),false);
});

test("duplicate saves from separate seasons are merged only after same-person provider evidence appears",async()=>{
  const a=await load;
  const archive=player({ids:{asa:"abc123"},sportecId:null}), arcIdx=a.watchlistIndex([archive],2025);
  const local=player({ids:{opta:"111111"}}), localIdx=a.watchlistIndex([local],2026);
  const older=save(archive,2025,arcIdx,a)[0], newer=save(local,2026,localIdx,a)[0];
  assert.equal(a.advanceWatchlist([older,newer],localIdx,cache(),2026).length,2);
  const merged=a.advanceWatchlist([older,newer],a.watchlistIndex([player()],2026),cache(newTime),2026);
  assert.deepEqual(merged.map(e=>e.id),[older.id]);
  assert.ok(merged[0].keys.includes(newer.id));
});

test("Stock Watch retains both dated grades and minutes after a verified move and reload",async()=>{
  const a=await load,p=player(),old=a.watchlistIndex([p],2026);
  let saved=a.advanceWatchlist(save(p,2026,old,a),old,cache(),2026);
  const changed=player({overall:75,mins:980}), latest=a.watchlistIndex([changed],2026);
  const expected={
    season:2026,delta:4,
    from:{generated:oldTime,grade:71,minutes:900},
    to:{generated:newTime,grade:75,minutes:980},
  };
  assert.equal(a.watchlistRows(saved,old,cache(),2026)[0].stockMove,null);
  assert.deepEqual(a.watchlistRows(saved,latest,cache(newTime),2026)[0].stockMove,expected);
  saved=a.advanceWatchlist(saved,latest,cache(newTime),2026);
  assert.deepEqual(a.watchlistRows(a.decodeWatchlist(a.encodeWatchlist(saved)),latest,cache(newTime),2026)[0].stockMove,expected);
  assert.equal(a.watchlistRows(saved,a.watchlistIndex([player({overall:75,mins:981})],2026),cache(newTime),2026)[0].stockMove,null);
});

test("Stock Watch will not share a legacy delta, incomplete provenance, or minutes that went backwards",async()=>{
  const a=await load,p=player(),old=a.watchlistIndex([p],2026);
  const saved=a.advanceWatchlist(save(p,2026,old,a),old,cache(),2026);
  delete saved[0].point.minutes; // v1 entry made before Stock Watch
  const changed=player({overall:67,mins:980}), latest=a.watchlistIndex([changed],2026);
  const legacy=a.watchlistRows(saved,latest,cache(newTime),2026)[0];
  assert.equal(legacy.delta,-4);
  assert.equal(legacy.stockMove,null);
  saved[0].point.minutes=900;
  const later=a.advanceWatchlist(saved,latest,cache(newTime),2026);
  for (const corrupt of [
    {from:{...later[0].point.from,minute:900,minutes:null}},
    {from:{...later[0].point.from,generated:newTime}},
    {from:{...later[0].point.from,season:2025}},
    {from:{...later[0].point.from,method:"different"}},
    {from:{...later[0].point.from,grade:72}},
  ]) {
    const invalid=a.decodeWatchlist(a.encodeWatchlist([{...later[0],point:{...later[0].point,...corrupt}}]));
    assert.equal(a.watchlistRows(invalid,latest,cache(newTime),2026)[0].stockMove,null);
  }
  assert.equal(a.watchlistRows(saved,a.watchlistIndex([player({overall:70,mins:890})],2026),cache(newTime),2026)[0].stockMove,null);
  assert.equal(a.watchlistRows(saved,latest,{season:2026,generated:newTime},2026)[0].stockMove,null);
});
