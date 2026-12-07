const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {metaFor} = require("../functions/[[path]].js");
const {buildPowerRankings} = require("../src/analytics/power-rank.mjs");
const {playerSlugIndex} = require("../src/routing/routes.mjs");
const {validatePlayer,preparePlayerForGrading} = require("../src/grading/prepare-player.mjs");
const {computeGrades} = require("../src/grading/engine.mjs");
const {findUpcomingFixture} = require("../src/data/scheduled-fixtures.mjs");

test("generated previews agree with the browser and real rank snapshot for every club", t => {
  const root = path.join(__dirname,"..");
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),"usfi-route-preview-"));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const dataDir = path.join(cwd,"public","data");
  fs.mkdirSync(dataDir,{recursive:true});
  for (const file of ["mls-cache.json","mls-cache-2024.json","mls-cache-2025.json","team-form-2026.json","rank-history.json","rank-history-2026.json"]) {
    fs.copyFileSync(path.join(root,"public","data",file),path.join(dataDir,file));
  }
  const run = script => execFileSync(process.execPath,[path.join(root,script)],{cwd,encoding:"utf8"});
  run("build-routes.js");
  run("snapshot-rankings.js");
  const read = file=>JSON.parse(fs.readFileSync(path.join(dataDir,file),"utf8"));
  const routes=read("routes.json"), cache=read("mls-cache.json"), snap=read("rank-history.json").at(-1);
  const sources=cache.players.filter(r=>r?.n&&r.t&&typeof r.n==="string");
  const prepared=sources.map(r=>validatePlayer(r)).map(preparePlayerForGrading);
  const grades=computeGrades(prepared.filter(p=>p.raw.m>=1));
  const roster=cache.standings.map(s=>{
    const players=prepared.filter((p,i)=>p.raw.t===s.team&&!p.raw.departed&&!sources[i].missingRuns&&sources[i].minutesSource!==null&&p.raw.m>0&&Number.isFinite(grades[p.id]?.overall));
    const sum=players.reduce((a,p)=>a+grades[p.id].overall*sources[Number(p.id.slice(1))].m,0);
    const weight=players.reduce((a,p)=>a+sources[Number(p.id.slice(1))].m,0);
    return {abbr:s.team,count:players.length,overall:players.length?Math.round(sum/weight):null};
  });
  const browserPower=Object.fromEntries(buildPowerRankings(roster,cache.standings,{formData:read("team-form-2026.json"),season:cache.season}).map(t=>[t.abbr,t.powerRank]));
  for(const club of Object.values(routes.teams)){
    assert.equal(club.g,roster.find(t=>t.abbr===club.abbr)?.overall??null,club.abbr);
    assert.equal(club.g,snap.grade[club.abbr]??null,club.abbr);
    assert.equal(club.rank,browserPower[club.abbr]??null,club.abbr);
    assert.equal(club.rank,snap.power[club.abbr]??null,club.abbr);
  }
  if(cache.coverageRevisionAt==="2026-12-06T20:33:09.927Z"){
    assert.equal(routes.teams["san-jose-earthquakes"].rank,14);
    assert.match(metaFor("/teams/san-jose-earthquakes",routes).meta.desc,/#14 in the composite rankings/);
  }
  const {fromSlug} = playerSlugIndex(prepared, p=>p.raw.n, p=>p.raw.t);
  let unknown=0;
  for(const [slug,p] of Object.entries(fromSlug)){
    const source=sources[Number(p.id.slice(1))], row=routes.players[slug];
    assert.equal(row.gl,source.g??null,slug);
    assert.equal(row.as,source.assistSrc==="unknown"?null:source.as??null,slug);
    if(row.gl===null||row.as===null)unknown++;
    if(source.departed)assert.equal(row.clubStatus,"departed",slug);
  }
  if(cache.coverageRevisionAt==="2026-12-06T20:33:09.927Z")assert.equal(unknown,81);
  const ilie=metaFor("/players/ilie-sanchez",routes);
  assert.equal(routes.players["ilie-sanchez"].clubStatus,"departed");
  assert.equal(ilie.status,200);
  assert.match(ilie.meta.title,/Ilie Sánchez.*last club: Austin FC/);
  assert.match(ilie.meta.desc,/Austin FC.*1 G, 0 primary A/,"real zero stays visible");
  assert.equal(ilie.meta.jsonld.affiliation,undefined);
  assert.match(fs.readFileSync(path.join(cwd,"public/sitemap.xml"),"utf8"),/\/players\/ilie-sanchez</);
  const unknownPlayer=Object.entries(routes.players).find(([,p])=>p.gl===null && p.as===null);
  assert.doesNotMatch(metaFor("/players/"+unknownPlayer[0],routes).meta.desc,/\b(?:\d+ G|\d+ primary A)\b/);
});

test("only confirmed current roster status gives the player a schema affiliation", () => {
  for(const [clubStatus, text, eligible] of [["current",/Midfielder, Austin FC/,true],["departed",/last club: Austin FC/,false],["unconfirmed",/last recorded club: Austin FC/,false],[undefined,/last recorded club: Austin FC/,false]]){
    const routes={season:2026,players:{p:{n:"Player",pos:"Midfielder",t:"ATX",tn:"Austin FC",clubStatus}}};
    const {meta}=metaFor("/players/p",routes);
    assert.match(meta.title,text);
    assert.equal(meta.jsonld.affiliation?.name,eligible?"Austin FC":undefined);
  }
});

test("head-to-head metadata only becomes SportsEvent metadata for a confirmed future fixture", () => {
  const now=Date.parse("2026-10-09T12:00:00Z");
  const routes={season:2026,teams:{columbus:{name:"Columbus Crew",abbr:"CLB"},ne:{name:"New England Revolution",abbr:"NE"}}};
  const match={id:"1",home:"NE",away:"CLB",status:"Scheduled",date:"2026-10-10T12:00:00Z"};
  const check=(fixtures,season="")=>metaFor("/matchup/clb-v-ne",{...routes,fixtures},season,null,{now});
  for(const fixtures of [[], [{...match,completed:true}], [{...match,inProgress:true}], [{...match,status:"Postponed"}], [{...match,status:"Cancelled"}], [{...match,status:"Live"}],[{...match,status:""}], [{...match,date:"2026-10-08T12:00:00Z"}]]){
    assert.equal(findUpcomingFixture(fixtures,"CLB","NE",now),null);
    const {status,meta}=check(fixtures);
    assert.equal(status,200);
    assert.match(meta.title,/Head-to-Head/);
    assert.doesNotMatch(meta.desc,/hosts |2026-10-10/);
    assert.equal(meta.jsonld,undefined);
  }
  const {meta}=check([match]);
  assert.match(meta.title,/New England Revolution v Columbus Crew — Match Preview/);
  assert.match(meta.desc,/New England Revolution hosts Columbus Crew/);
  assert.equal(meta.url,"https://usfootyindex.com/matchup/ne-v-clb");
  assert.equal(meta.jsonld["@type"],"SportsEvent");
  assert.equal(meta.jsonld.startDate,match.date);
  assert.equal(meta.jsonld.homeTeam.name,"New England Revolution");
  const archived=check([match],"?season=2025").meta;
  assert.match(archived.title,/Head-to-Head.*2025 MLS archive/);
  assert.equal(archived.jsonld,undefined);
  assert.equal(metaFor("/matchup/clb-v-clb",routes).status,404);
});
