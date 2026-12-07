const {test}=require("node:test");
const assert=require("node:assert/strict");
const api=import("../src/data/scout-picks.mjs");
const kickoff="2026-12-13T01:30Z";
const before=Date.parse("2026-12-12T22:00Z");
const base={season:2026,competition:"regular-season",id:"late-33",home:"CLB",away:"NYC",date:kickoff};
const final={...base,homeScore:2,awayScore:1};
const mem=()=>{const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};};

test("a regular pick saves locally, accepts all outcomes before kickoff, and preserves the original Index lean",async()=>{
  const a=await api, s=mem();
  assert.equal(a.writeScoutPick(s,2026,base,"home",before,"away").status,"saved");
  assert.equal(a.writeScoutPick(s,2026,base,"draw",before+1,"draw").status,"saved");
  const [p]=a.readScoutPicks(s).picks;
  assert.equal(p.choice,"draw");assert.equal(p.lean,"away");
  assert.equal(a.scoutIdentity(2026,base),p.key);
  assert.deepEqual(a.scoutPickResult(p,[{...final,homeScore:0,awayScore:0}]),{outcome:"draw",correct:true,leanCorrect:false});
  assert.equal(a.scoutPickResult(p,[{...final,homeScore:null,awayScore:0}]),null);
});

test("a choice locks at the original kickoff, even if the match is later rescheduled",async()=>{
  const a=await api,s=mem(),time=Date.parse(kickoff);
  assert.equal(a.writeScoutPick(s,2026,base,"away",before,"even").status,"saved");
  assert.equal(a.readScoutPicks(s).picks[0].lean,null);
  assert.equal(a.writeScoutPick(s,2026,base,"home",time,"home").status,"locked");
  const future={...base,date:"2026-12-15T17:00Z"};
  assert.equal(a.writeScoutPick(s,2026,future,"draw",time+500,"home").status,"locked");
  assert.equal(a.writeScoutPick(s,2026,future,"draw",before+20,"home").status,"saved");
  const [p]=a.readScoutPicks(s).picks;
  assert.equal(p.date,kickoff);assert.equal(p.lean,null);
  assert.equal(a.scoutPickResult(p,[{...final,date:future.date}]).leanCorrect,null);
});

test("verified playoff winner decides only an explicit advancement pick",async()=>{
  const a=await api,s=mem(),playoff={...base,competition:"playoffs",advancePick:true};
  assert.deepEqual(a.scoutChoices(playoff),["home","away"]);
  assert.equal(a.writeScoutPick(s,2026,{...playoff,advancePick:false},"away",before,"away").status,"locked");
  assert.equal(a.writeScoutPick(s,2026,playoff,"draw",before,"home").status,"locked");
  assert.equal(a.writeScoutPick(s,2026,playoff,"away",before,"away").status,"saved");
  const [p]=a.readScoutPicks(s).picks;
  assert.equal(p.lean,null);
  assert.equal(a.scoutPickResult(p,[{...playoff,homeScore:3,awayScore:1}]),null);
  assert.equal(a.scoutPickResult(p,[{...playoff,winner:"XYZ"}]),null);
  assert.deepEqual(a.scoutPickResult(p,[{...playoff,homeScore:1,awayScore:1,winner:"NYC"}]),{outcome:"away",correct:true,leanCorrect:null});
});

test("verified finals cannot cross seasons, competitions, fixture identities, or contradictory outcomes",async()=>{
  const a=await api;
  const p=a.scoutSavePick(2026,base,"home",before,"home");
  for(const other of [
    {...final,season:2025},{...final,competition:"playoffs"},
    {...final,id:"another"},{...final,away:"MIA"},{...final,date:"2026-12-12T20:00Z"},
    {...final,homeScore:null}
  ]) assert.equal(a.scoutPickResult(p,[other]),null);
  assert.equal(a.scoutPickResult(p,[final,{...final,homeScore:0}]),null);
  assert.deepEqual(a.scoutPickResult(p,[final]),{outcome:"home",correct:true,leanCorrect:true});
});

test("refuses unsuitable fixture and handles denied or malformed local storage",async()=>{
  const a=await api;
  for(const malformed of [{...base,date:"2026-12-12"},{...base,away:"CLB"},{...base,id:null},
    {...base,cancelled:true},{...base,status:"Postponed"},{...base,status:"Cancelled"},{...base,inProgress:true},{...base,completed:true}]) {
    assert.equal(a.scoutSavePick(2026,malformed,"draw",before,"home"),null);
  }
  assert.equal(a.writeScoutPick(null,2026,base,"draw",before,null).status,"unavailable");
  const s=mem();s.setItem(a.SCOUT_STORAGE,'[{},{"choice":"home"}]');
  assert.deepEqual(a.readScoutPicks(s),{ok:true,picks:[]});
  s.setItem(a.SCOUT_STORAGE,'{');
  assert.equal(a.writeScoutPick(s,2026,base,"draw",before,null).status,"saved");
  assert.equal(a.writeScoutPick({...s,setItem:()=>{throw Error("quota")}},2026,base,"draw",before,null).status,"unavailable");
});
