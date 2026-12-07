const test=require("node:test");
const assert=require("node:assert/strict");
const {clubDebate, readClubDebateRequest, clubDebateSharePath, readClubDebateVote, saveClubDebateVote, CLUB_DEBATE_STORAGE}=require("../src/data/club-debate.mjs");
const now=Date.parse("2026-12-07T05:00:01Z"), generated="2026-12-06T19:03:51.196Z";
const p=(id,name,position="Forward",overrides={})=>({id,name,team:"CLB",teamName:"Columbus Crew",position,overall:83,rated:true,
  mins:950,rosterConfirmed:true,departed:false,recordedGoals:9,officialXg:7.4,chances:22,clearances:40,aerials:25,...overrides});
const a=p("a","One Forward","FW",{mins:1120}),b=p("b","Two Forward"),c=p("c","Strong Defender","Defender"),
  d=p("d","Other Defender","DF"),e=p("e","New Midfielder","MF");
const opts={players:[a,b,c,d,e],club:"CLB",season:2026,currentSeason:2026,generated,now};
const memory=()=>{const contents=new Map();return {getItem:k=>contents.get(k)??null,setItem:(k,v)=>contents.set(k,v)};};

test("one deterministic comparable weekly debate rotates across Eastern Monday, regardless of input order",()=>{
  const first=clubDebate(opts);
  assert.equal(first.week,"2026-12-07");
  const last=clubDebate({...opts,now:now-2000});
  assert.equal(last.week,"2026-11-30");
  assert.notEqual(first.prompt,last.prompt);
  assert.deepEqual(clubDebate({...opts,players:opts.players.slice().reverse()}).slugs,first.slugs);
  assert.equal(first.players.length,2);
  assert.ok(first.record.metrics.length);
  assert.ok(first.record.players.every(r=>r.grade===83));
});

test("without two comparable roster-confirmed, season-rated same-group players there is no debate",()=>{
  for(const info of [{departed:true},{rosterConfirmed:false},{mins:449},{rated:false},{overall:null},{position:"Midfielder"},{team:"TOR"},
    {recordedGoals:null,officialXg:null,assists:null}]){
    assert.equal(clubDebate({...opts,players:[a,{...b,...info}]}),null);
  }
  assert.equal(clubDebate({...opts,players:[null,a,b,{...b,id:"duplicate"}]}),null);
  assert.equal(clubDebate({...opts,players:[p(1,"One Keeper","GK",{saves:80,gkBasis:"fallback"}),p(2,"Other Keeper","Goalkeeper",{saves:42,gkBasis:"official"})]}),null);
  assert.equal(clubDebate({...opts,generated:"missing"}),null);
  assert.equal(clubDebate({...opts,currentSeason:2027}),null);
});

test("shared debate pins eligible players, season, Eastern week and optional selected player",()=>{
  const result=clubDebate({...opts,players:[a,b]});
  const path=clubDebateSharePath(result,result.slugs[1]);
  const request=readClubDebateRequest(new URL(path,"https://usfootyindex.com").search);
  const next=clubDebate({...opts,now:now+7*86400000,request});
  assert.equal(next.week,result.week);assert.equal(next.pick,result.slugs[1]);assert.deepEqual(next.slugs,result.slugs);
  assert.equal(next.isCurrentWeek,false);
  assert.equal(clubDebate({...opts,request,season:2025,currentSeason:2025}),null);
  assert.equal(clubDebate({...opts,players:[a,{...b,departed:true},c,d],request}),null);
  assert.equal(clubDebate({...opts,request:{...request,week:"2026-12-14"}}),null);
  assert.equal(clubDebateSharePath(result,"made-up"),null);
  for(const query of ["?club=FAKE", "?club=CLB&club=TOR", "?week=2026-12-07",
    "?club=CLB&season=2026&week=2026-12-08&players=one-forward,two-forward",
    "?club=CLB&season=2026&week=2026-12-07&players=one-forward,two-forward&pick=made-up",
    "?club=CLB&season=2026&week=2026-12-07&players=one-forward,one-forward"])
    assert.deepEqual(readClubDebateRequest(query),{invalid:true});
});

test("one local vote per club, edition and week; votes pin the pair and don't carry into history",()=>{
  const storage=memory(), result=clubDebate({...opts,players:[a,b]});
  const selected=saveClubDebateVote(storage,result,result.slugs[1]);
  assert.equal(readClubDebateVote(storage,result).pick,result.slugs[1]);
  assert.equal(saveClubDebateVote(storage,result,result.slugs[0]),null);
  const updated=clubDebate({...opts,saved:selected});
  assert.deepEqual(updated.slugs,result.slugs);
  assert.equal(saveClubDebateVote(storage,{...result,isCurrentWeek:false,week:"2026-11-30"},result.slugs[1]),null);
  assert.ok(saveClubDebateVote(storage,{...result,week:"2026-12-14"},result.slugs[0]));
  storage.setItem(CLUB_DEBATE_STORAGE,"invalid");
  assert.equal(readClubDebateVote(storage,result),null);
  assert.equal(saveClubDebateVote({getItem:()=>null,setItem:()=>{throw Error("storage unavailable");}},result,result.slugs[0]),null);
});
