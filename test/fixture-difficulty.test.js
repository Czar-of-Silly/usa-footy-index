const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const path=require("node:path");
const {buildSync}=require("esbuild");
const {fixtureDifficulty}=require("../src/analytics/fixture-difficulty.mjs");
const {buildPowerRankings}=require("../src/analytics/power-rank.mjs");

const before=Date.parse("2026-11-01T12:00:00Z");
const clubs = ["CLB","NE","SJ","SEA","VAN","TOR","MIA","DC"];
const standings = clubs.map(team=>({team}));
const schedule=(id,home,away,day=7,extra={})=>({id,home,away,phase:"regular",completed:false,status:"Scheduled",
  date:`2026-11-${String(day).padStart(2,"0")}T21:00:00Z`,...extra});
const byClub=(rows,team)=>rows.find(row=>row.team===team);

test("the real Decision Day fixture slate uses the same Power scores as the standings, not team grades",()=>{
  const {standings}=require("../public/data/mls-cache-2026.json");
  const formData=require("../public/data/team-form-2026.json");
  const snapshot=require("../public/data/rank-history-2026.json").at(-1);
  const power=buildPowerRankings(Object.entries(snapshot.grade).map(([abbr,overall])=>({abbr,overall,count:1})),standings,{formData,season:2026});
  const canonical=new Map(power.map(r=>[r.abbr,r.power]));
  const actual=require("../public/data/regular-season-results-2026.json").results;
  // Rewind to before kickoff. Use the actual slate/teams and known ratings to
  // exercise the panel, not to make retroactive claims about pregame ratings.
  const cutoff=Date.parse("2026-11-07T20:00:00Z");
  const upcoming=actual.filter(row=>Date.parse(row.date)>cutoff).map(row=>({
    id:row.id,home:row.home,away:row.away,date:row.date,phase:"regular",status:"Scheduled",completed:false
  }));
  const rows=fixtureDifficulty(upcoming,power,standings,2026,cutoff);
  assert.equal(upcoming.length,15);
  assert.equal(rows.length,30);
  assert.ok(rows.every(row=>row.games.length===1&&row.score===canonical.get(row.games[0].opponent)));
  assert.ok(rows.some(row=>row.score!==snapshot.grade[row.games[0].opponent]));
  assert.deepEqual(byClub(rows,"CLB").games.map(g=>[g.opponent,g.venue]),[["CHI","A"]]);
});

test("postponed, live, completed, out-of-season, playoff and duplicate fixtures never pad difficulty",()=>{
  const good=schedule("match","CLB","NE");
  const rows=fixtureDifficulty([
    good,{...good},{...good,id:"gone",status:"Postponed"},{...good,id:"cancel",status:"Canceled"},
    {...good,id:"live",inProgress:true},{...good,id:"finished",completed:true},
    {...good,id:"past",date:"2026-10-27T21:00:00Z"},
    {...good,id:"outside",date:"2027-03-07T21:00:00Z"},
    {...good,id:"cup",phase:"playoffs"},{...good,id:"nonleague",away:"FAKE"},
    {...good,id:"conflict"},{...good,id:"conflict",home:"VAN"},{...good,id:"conflict"},
  ],[{abbr:"CLB",power:70},{abbr:"NE",power:64}],standings,2026,before);
  assert.deepEqual(rows.map(r=>[r.team,r.games.map(g=>g.id)]),[["NE",["match"]],["CLB",["match"]]]);
  assert.deepEqual(fixtureDifficulty([],[],standings,2026,before),[]);
  assert.deepEqual(fixtureDifficulty([good],[{abbr:"CLB",power:70}],standings,2024,before),[]);
});

test("missing ratings withhold the next-five average rather than filling it or skipping to a sixth opponent",()=>{
  const list=[schedule("6","CLB","MIA",8),schedule("5","CLB","VAN",7),schedule("3","CLB","SJ",4),
    schedule("4","CLB","SEA",5),schedule("1","CLB","NE",2),schedule("2","TOR","CLB",3)];
  const rated=[{abbr:"CLB",power:72},{abbr:"NE",power:0},{abbr:"SJ",power:69},{abbr:"SEA",power:81},
    {abbr:"VAN",power:89},{abbr:"MIA",power:99}];
  const raw=fixtureDifficulty(list,rated,standings,2026,before);
  const row=byClub(raw,"CLB");
  assert.deepEqual(row.games.map(g=>g.id),["1","2","3","4","5"]);
  assert.deepEqual(row.games.map(g=>g.power),[0,null,69,81,89]);
  assert.equal(row.score,null);
  assert.equal(row.rank,null);
  assert.equal(raw.at(-1),row);
  assert.equal(byClub(fixtureDifficulty(list,[...rated,{abbr:"TOR",power:46}],standings,2026,before),"CLB").score,57);
});

test("rendered panel explains unranked clubs and doesn't render for an empty slate",()=>{
  const {outputFiles}=buildSync({absWorkingDir:path.join(__dirname,".."),entryPoints:["src/pages/fixture-difficulty.jsx"],
    bundle:true,write:false,format:"cjs",jsxFactory:"React.createElement"});
  const m={exports:{}};
  vm.runInNewContext(outputFiles[0].text,{module:m,exports:m.exports,window:{},
    React:{createElement:(tag,props,...children)=>({tag,props,children})}});
  const {FixtureDifficulty}=m.exports;
  const text=n=>Array.isArray(n)?n.map(text).join(" "):n&&typeof n==="object"?text(n.children):typeof n==="string"?n:"";
  const elements=n=>Array.isArray(n)?n.flatMap(elements):n&&typeof n==="object"?[n,...elements(n.children)]:[];
  const rows=fixtureDifficulty([schedule("1","CLB","NE")],[{abbr:"CLB",power:71}],standings,2026,before);
  for (const isMobile of [false,true]) {
    const e=FixtureDifficulty({rows,isMobile});
    assert.match(text(e),/opponent Power score/);
    assert.deepEqual(elements(e).filter(n=>n.props?.["data-average-power"]!==undefined).map(n=>n.props["data-average-power"]),[71,"unavailable"]);
    assert.match(text(e),/1 club is.*unranked/);
  }
  assert.equal(FixtureDifficulty({rows:[],isMobile:true}),null);
});
