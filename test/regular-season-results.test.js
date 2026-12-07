const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { buildSync } = require("esbuild");
const { matchupClubForm, matchupResults, regularSeasonResultsFromScoreboard, verifiedRegularSeasonResults } = require("../src/data/regular-season-results");
const { publishedClubForm } = require("../src/data/team-form");
const data = require("../public/data/regular-season-results-2026.json");
const { standings } = require("../public/data/mls-cache-2026.json");
const clubForm = require("../public/data/team-form-2026.json");

test("the complete published ledger reconciles to standings and preserves both Crew-Revolution meetings", () => {
  const results = verifiedRegularSeasonResults(data, 2026, standings);
  assert.equal(results.length, 510);
  assert.deepEqual(matchupResults(results, "CLB", "NE").map(m => [m.id, m.home, m.homeScore, m.awayScore, m.away]), [
    ["761758", "CLB", 1, 3, "NE"], ["761552", "NE", 2, 1, "CLB"],
  ]);
  for (const s of standings) {
    const fromLedger = matchupClubForm(results, s.team, null);
    const fromForm = matchupClubForm(null, s.team, publishedClubForm(clubForm, 2026, s));
    assert.deepEqual(fromLedger, fromForm, s.team);
  }
  assert.deepEqual(matchupClubForm(results, "CLB", null), { res: ["W","W","W","W","W"], pts: 15, n: 5 });
  assert.deepEqual(matchupClubForm(results, "NE", null), { res: ["W","W","W","L","L"], pts: 9, n: 5 });
});

test("withhold unrelated, partial, malformed and stale result snapshots, never claim zero meetings", () => {
  assert.equal(verifiedRegularSeasonResults(data, 2025, standings), null);
  assert.equal(verifiedRegularSeasonResults({ ...data, competition:"playoffs" }, 2026, standings), null);
  assert.equal(verifiedRegularSeasonResults({ ...data, results:data.results.slice(1) }, 2026, standings), null);
  assert.equal(verifiedRegularSeasonResults({ ...data, results:[{...data.results[0],homeScore:null},...data.results.slice(1)] }, 2026, standings), null);
  const updated = standings.map((s,i) => i ? s : { ...s, gf:s.gf+1 });
  assert.equal(verifiedRegularSeasonResults(data, 2026, updated), null);
  assert.equal(matchupResults(null,"CLB","NE"), null);
});

test("scoreboard builder only accepts pinned regular-season finals and exact totals", () => {
  const date="2026-03-03T20:00:00Z";
  const stage={ year:2026, slug:"regular-season", type:13846 };
  const event={
    id:"8", date, season:stage,
    competitions:[{ status:{type:{completed:true,name:"STATUS_FULL_TIME"}}, competitors:[
      { homeAway:"away", team:{id:"20"}, score:"0" },
      { homeAway:"home", team:{id:"10"}, score:"2" },
    ] }],
  };
  const teams={ CLB:{id:"10"}, NE:{id:"20"} };
  const table=[{team:"CLB",w:1,d:0,l:0,gf:2,ga:0},{team:"NE",w:0,d:0,l:1,gf:0,ga:2}];
  const playoff={...event,id:"9",season:{...stage,slug:"eastern-conference-playoffs---round-one"}};
  const out=regularSeasonResultsFromScoreboard({events:[event,event,playoff]},["8"],teams,table,2026);
  assert.deepEqual(out.results,[{id:"8",date,home:"CLB",away:"NE",homeScore:2,awayScore:0}]);
  assert.equal(regularSeasonResultsFromScoreboard({events:[event,playoff]},["8","9"],teams,table,2026),null);
  assert.equal(regularSeasonResultsFromScoreboard({events:[event]},["8"],teams,[table[0],{...table[1],gf:1}],2026),null);
  assert.equal(regularSeasonResultsFromScoreboard({events:[event,{...event,date:"2026-03-04T20:00:00Z"}]},["8"],teams,table,2026),null);
});

const { outputFiles } = buildSync({
  absWorkingDir:path.join(__dirname,".."), entryPoints:["src/pages/matchup.jsx"],
  bundle:true, write:false, format:"cjs", jsxFactory:"React.createElement",
});
const moduleStub={exports:{}};
vm.runInNewContext(outputFiles[0].text,{
  module:moduleStub, exports:moduleStub.exports, window:{},
  React:{useMemo:fn=>fn(),createElement:(tag,props,...children)=>({tag,props,children})},
});
const flatten=node=>Array.isArray(node) ? node.map(flatten).join(" ") :
  node&&typeof node==="object" ? flatten(node.children) : (node??"").toString();
const render=props=>flatten(moduleStub.exports.MatchupView({
  home:"CLB",away:"NE",teams:[],standings,matches:[],players:[],logos:{},isMobile:true,
  ...props,
})).replace(/\s+/g," ");

test("actual matchup page uses the regular-season record with an empty rolling fixture feed", () => {
  const page=render({season:2026,results:data,teamForm:clubForm});
  assert.match(page,/Head-to-Head/);
  assert.match(page,/15 · Form points, last five · 9/);
  assert.match(page,/Regular-season head to head 2 meetings.*CLB 1–3 NE.*NE 2–1 CLB/);
  assert.doesNotMatch(page,/Playoffs|Verified match history unavailable/);
  const missing=render({season:2025,results:data,teamForm:clubForm});
  assert.match(missing,/Verified match history unavailable/);
  assert.match(missing,/Verified regular-season form unavailable/);
});
