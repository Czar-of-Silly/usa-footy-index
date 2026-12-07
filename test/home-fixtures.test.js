const test = require("node:test");
const assert = require("node:assert/strict");
const {homePlayoffSlate, playoffScoreLine} = require("../src/data/home-fixtures.mjs");
const {publishedClubForm} = require("../src/data/team-form.js");

const now = Date.parse("2026-12-06T16:00Z");
const completed = {id: "crew", home: "NE", away: "CLB", date: "2026-12-06T00:30Z", completed: true, winner: "NE", homeScore: 2, awayScore: 1};
const scheduled = {id: "future", home: "SJ", away: "VAN", date: "2026-12-07T00:30Z", status:"Scheduled"};
test("homepage can show a recent playoff final and a coming fixture separately", () => {
  const invalid = {...completed, id:"unverified", homeScore:null};
  const past = {...scheduled, id:"past", date:"2026-12-04T00:30Z"};
  const cancelled = {...scheduled, id:"cancelled", status:"Canceled"};
  const inProgress = {...past, id:"live", inProgress:true, homeScore:1, awayScore:0};
  assert.deepEqual(homePlayoffSlate([scheduled, completed, invalid, past, cancelled, inProgress], {now}), {
    latest: [completed], upcoming: [inProgress, scheduled],
  });
  assert.deepEqual(homePlayoffSlate([scheduled, completed], {now, club:"CLB", limit:1}), {
    latest: [completed], upcoming: [],
  });
});
test("playoff scorelines label shootouts and do not show guessed scores", () => {
  assert.equal(playoffScoreLine(scheduled), "SJ vs VAN");
  assert.equal(playoffScoreLine(completed), "NE 2–1 CLB");
  assert.equal(playoffScoreLine({...completed, homeScore:1, homePens:4, awayPens:3}), "NE 1–1 CLB (4–3 pens)");
});
test("verified final five regular-season results are available for Columbus independently of playoffs", () => {
  const form = require("../public/data/team-form-2026.json");
  const standings = require("../public/data/mls-cache-2026.json").standings;
  const clb = standings.find(r => r.team === "CLB");
  assert.deepEqual(publishedClubForm(form, 2026, clb).results, ["W","W","W","W","W"]);
  assert.equal(publishedClubForm(form, 2025, clb), null);
  assert.equal(publishedClubForm(form, 2026, {...clb, pts:0}), null);
});

const {homeRegularSeasonFeed} = require("../src/data/home-fixtures.mjs");
const seasonLedger = require("../public/data/regular-season-results-2026.json");
const {standings} = require("../public/data/mls-cache-2026.json");
const playoffs = require("../public/data/playoffs-2026.json").games;
const useFeed = (opts={}) => homeRegularSeasonFeed({ season:2026, standings, ledger:seasonLedger,
  club:"TOR", matches:[], now:Date.parse("2026-12-07T16:00Z"), ...opts });

test("home regular scores use the verified ledger when the rolling feed is empty", () => {
  const home=useFeed();
  assert.deepEqual(home.clubLatest.map(g=>g.completed),[true,true,true,true,true]);
  const last=home.clubLatest[0];
  assert.deepEqual([last.home,last.homeScore,last.awayScore,last.away],["PHI",4,1,"TOR"]);
  assert.equal(home.visitMatches.length,20);
  assert.ok(home.visitMatches.every(g=>[g.home,g.away].includes("TOR")));
  assert.equal(home.latest.length,6);
  assert.equal(home.clubNext,null);
  assert.deepEqual(home.upcoming,[]);
  const noBundle=useFeed({ledger:null});
  assert.deepEqual(noBundle.latest,[]);
  assert.deepEqual(noBundle.visitMatches,[]);
  const wrongBundle=useFeed({ledger:{...seasonLedger,season:2025}});
  assert.deepEqual(wrongBundle.clubLatest,[]);
  assert.deepEqual(wrongBundle.visitMatches,[]);
  const staleStandings=standings.map(s=>s.team==="TOR"?{...s,gf:s.gf+1}:s);
  assert.deepEqual(useFeed({standings:staleStandings}).clubLatest,[]);
});

test("a completed ledger ID cannot still be upcoming, and no playoff or impossible rolling score enters regular data", () => {
  const match=useFeed().clubLatest[0];
  const upcoming={...scheduled, id:"tor-future", phase:"regular", home:"TOR", away:"VAN",date:"2026-12-09T22:00Z"};
  const invalidFinal={...completed, id:"invalid", phase:"regular",home:"TOR",homeScore:null};
  const stampedPlayoff={...completed, id:"stamped-playoff", phase:"playoffs",home:"TOR"};
  const matches=[{...match,phase:"regular",completed:false,status:"Scheduled",date:"2026-12-08T22:00Z"},upcoming,stampedPlayoff,invalidFinal];
  const home=useFeed({matches});
  assert.deepEqual(home.upcoming,[upcoming]);
  assert.deepEqual(home.clubNext,upcoming);
  assert.deepEqual(home.clubLatest[0],match);
  assert.equal(home.visitMatches.filter(g=>g.id===match.id).length,1);
  const withoutLedger=useFeed({matches:[stampedPlayoff,invalidFinal],ledger:null});
  assert.deepEqual(withoutLedger.visitMatches,[]);
});

const { buildSync } = require("esbuild");
const path=require("node:path"), vm=require("node:vm");
const {outputFiles}=buildSync({entryPoints:["src/pages/my-club.jsx"],absWorkingDir:path.join(__dirname,".."),
  format:"cjs",bundle:true,write:false,jsxFactory:"React.createElement"});
const root={exports:{}};
vm.runInNewContext(outputFiles[0].text,{module:root,exports:root.exports,window:{},Date,
  React:{useState:v=>[v,()=>{}],createElement:(tag,props,...children)=>({tag,props,children})}});
const markupText=node=>Array.isArray(node)?node.map(markupText).join(" "):
  node&&typeof node==="object"?markupText(node.children):typeof node==="string"?node:"";
const mobile=props=>markupText(root.exports.MobileMyClub({abbr:"TOR",homeRegular:useFeed(),playoffGames:playoffs,...props}));

test("mobile My Club shows Toronto's actual last league result and keeps Crew playoffs distinct", t => {
  t.mock.method(Date,"now",()=>Date.parse("2026-12-07T16:00Z"));
  assert.match(mobile(),/Last regular-season result · PHI 4–1 TOR · Nov 7/);
  assert.doesNotMatch(mobile(),/No confirmed match/);
  assert.match(mobile({abbr:"CLB",homeRegular:useFeed({club:"CLB"})}),/Last playoff result · NE 2–1 CLB/);
  assert.match(mobile({abbr:"NE",homeRegular:useFeed({club:"NE"})}),/Next playoff match · NE vs CLT/);
  const newRegular={...scheduled,home:"TOR",date:"2026-12-08T22:00Z",phase:"regular"};
  assert.match(mobile({homeRegular:useFeed({matches:[newRegular]})}),/Next regular-season match · TOR vs VAN/);
  const absent=mobile({homeRegular:useFeed({ledger:null})});
  assert.match(absent,/No confirmed match on the schedule/);
  assert.doesNotMatch(absent,/PHI 4–1 TOR/);
});
