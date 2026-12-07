const test=require('node:test');
const assert=require('node:assert/strict');
const lib=import('../src/data/build-your-xi.mjs');
const p=(id,name,position,team,props={})=>({id,name,position,team,teamName:team,mins:90,rated:true,overall:70,rosterConfirmed:true,...props});
const players=[
  p(1,"Lionel Messi","Forward","MIA"),
  p(2,"Luis Suárez","Forward","MIA"),
  p(3,"Cucho Hernández","Forward","CLB",{departed:true}),
  p(4,"Patrick Schulte","Goalkeeper","CLB"),
  p(5,"Darlington Nagbe","Midfielder","CLB"),
  p(6,"Steven Moreira","Defender","CLB"),
  p(7,"Minutes Unknown","Defender","RSL",{mins:null}),
  p(8,"Roster Unclear","Defender","COL",{rosterConfirmed:false}),
  p(9,"Mikael Uhre","Forward","PHI"),
  p(10,"Gonzalo Piovi","Defender","DC"),
  p(11,"Another Defender","Defender","RSL"),
  p(12,"Another Midfielder","MF","RSL"),
];

test('all XI formations have 11 unique slots and one goalkeeper',async()=>{
  const {XI_FORMATIONS,xiSlots,XI_NAMES}=await lib;
  for(const formation in XI_FORMATIONS){
    const slots=xiSlots(formation);
    assert.equal(slots.length,11);
    assert.equal(new Set(slots.map(x=>x.id)).size,11);
    assert.equal(slots.filter(x=>x.group==='GK').length,1);
    assert.equal(slots.filter(x=>XI_NAMES[x.id]).length,11);
  }
});
test('current XI uses verified club and minutes, archived lineups can include former players',async()=>{
  const {makeXIPlayerIndex}=await lib;
  const live=makeXIPlayerIndex(players,{current:true});
  const archive=makeXIPlayerIndex(players);
  assert.equal(live.slugs['patrick-schulte'].group,'GK');
  assert.equal(live.slugs['another-midfielder'].group,'MID');
  assert.equal(live.slugs['cucho-hernandez'],undefined);
  assert.equal(live.slugs['roster-unclear'],undefined);
  assert.equal(live.slugs['minutes-unknown'],undefined);
  assert.equal(archive.slugs['minutes-unknown'],undefined);
  assert.equal(archive.slugs['cucho-hernandez'].club,null);
});
test('wrong groups, unknown identities, and duplicate selections are safely removed',async()=>{
  const {makeXIPlayerIndex,xiSelection,xiCandidates}=await lib;
  const idx=makeXIPlayerIndex(players,{current:true});
  const slots=['lionel-messi','lionel-messi','mikael-uhre','steven-moreira','unknown'];
  const xi=xiSelection({formation:'4-3-3',slots},idx);
  assert.equal(xi.dropped,3);
  assert.deepEqual(xi.slots.slice(0,5),['lionel-messi','','mikael-uhre','','']);
  assert.equal(xi.slots.length,11);
  assert.deepEqual(xiCandidates(xi,idx,1,'suarez').map(x=>x.slug),['luis-suarez']);
  assert.deepEqual(xiCandidates(xi,idx,1,'philadelphia'),[]);
});
test('one club challenge protects club uniqueness and search eligibility',async()=>{
  const {makeXIPlayerIndex,xiSelection,xiCandidates}=await lib;
  const idx=makeXIPlayerIndex(players,{current:true});
  const xi=xiSelection({mode:'club',slots:['lionel-messi','luis-suarez','mikael-uhre']},idx);
  assert.equal(xi.dropped,1);
  assert.deepEqual(xi.slots.slice(0,3),['lionel-messi','','mikael-uhre']);
  assert.deepEqual(xiCandidates(xi,idx,1,'MIA'),[]);
  assert.deepEqual(xiSelection({mode:'club',slots:['lionel-messi','luis-suarez']},idx,{allowClubChallenge:false}).slots.slice(0,2),['lionel-messi','luis-suarez']);
});
test('formation transfer preserves compatible picks instead of silently changing positions',async()=>{
  const {makeXIPlayerIndex,xiSelection,xiTransfer,xiSlots}=await lib;
  const idx=makeXIPlayerIndex(players,{current:true});
  const xi=xiSelection({slots:['lionel-messi','luis-suarez','mikael-uhre','darlington-nagbe','','','steven-moreira','','','another-defender','patrick-schulte']},idx);
  const next=xiTransfer(xi,'3-5-2',idx);
  assert.equal(next.slots[10],'patrick-schulte');
  assert.equal(next.slots.filter(x=>x==='darlington-nagbe').length,1);
  assert.equal(next.slots.filter(x=>idx.slugs[x]?.group==='FWD').length,2);
  assert.ok(next.slots.every((x,i)=>!x||idx.slugs[x].group===xiSlots(next.formation)[i].group));
});
test('season-scoped shared links and local storage round-trip without claiming a malformed lineup',async()=>{
  const {makeXIPlayerIndex,xiSelection,xiSharePath,xiFromSearch,readXI,writeXI}=await lib;
  const idx=makeXIPlayerIndex(players,{current:true});
  const xi=xiSelection({mode:'club',slots:['lionel-messi']},idx);
  const route=xiSharePath(2026,xi);
  assert.ok(route.startsWith('/build-your-xi?season=2026&formation=4-3-3&challenge=club&xi='));
  assert.deepEqual(xiSelection(xiFromSearch(new URL(route,'https://usfootyindex.com').search,2026),idx),xi);
  const s=new URL(route,'https://usfootyindex.com').search;
  assert.equal(xiFromSearch(s,2025),null);
  assert.equal(xiFromSearch(s+'&xi=lionel-messi',2026),null);
  assert.equal(xiFromSearch(s.replace('lionel-messi','<img>'),2026),null);
  assert.equal(xiFromSearch(s.replace('4-3-3','__proto__'),2026),null);
  const m=new Map(), storage={getItem:key=>m.get(key),setItem:(key,value)=>m.set(key,value)};
  assert.equal(writeXI(storage,2026,xi),true);
  assert.deepEqual(xiSelection(readXI(storage,2026),idx),xi);
  assert.equal(readXI(storage,2025),null);
  assert.equal(writeXI({setItem:()=>{throw Error()}},2026,xi),false);
  assert.equal(readXI({getItem:()=>'{bad'},2026),null);
});
