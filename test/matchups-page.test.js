const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { buildSync } = require("esbuild");

// Render the actual JSX into an element tree without needing CDN React or a browser.
const { outputFiles } = buildSync({
  absWorkingDir: path.join(__dirname, ".."),
  entryPoints: ["src/pages/matchups.jsx"],
  bundle: true,
  write: false,
  format: "cjs",
  jsxFactory: "React.createElement",
});
const moduleStub = { exports: {} };
vm.runInNewContext(outputFiles[0].text, {
  module: moduleStub,
  exports: moduleStub.exports,
  window: {},
  React: { useMemo:fn=>fn(), createElement: (tag, props, ...children) => ({ tag, props, children }) },
});
const { MatchupsView } = moduleStub.exports;
const elements = node => Array.isArray(node) ? node.flatMap(elements)
  : node && typeof node === "object" ? [node, ...elements(node.children)] : [];
const text = node => Array.isArray(node) ? node.map(text).join(" ")
  : node && typeof node === "object" ? text(node.children) : typeof node === "string" ? node : "";
const render = (matches,extra={}) => MatchupsView({ matches, teams: [], logos: {}, isMobile: false, ...extra });

test("empty Matchups schedule points to the existing Playoffs link without adding a second link", () => {
  const page = render([]);
  assert.match(text(page), /No upcoming regular-season fixtures are listed.*MLS Cup Playoffs link above/);
  assert.equal(elements(page).filter(node => node.tag === "a").length, 0);
});

test("Matchups distinguishes upcoming fixtures and recent regular-season results", () => {
  const recent = { id: "recent", completed: true, home: "CLB", away: "CIN", date: "2026-10-01T18:00:00Z", homeScore: 2, awayScore: 1 };
  const future = { id: "future", completed: false, home: "CLB", away: "MIA", date: new Date(Date.now() + 86400000).toISOString() };
  const page = text(render([recent, future]));
  assert.match(page, /Upcoming regular-season fixtures/);
  assert.match(page, /Recent regular-season results/);
  assert.doesNotMatch(page, /No upcoming regular-season fixtures/);
  assert.match(text(render([recent])), /No upcoming regular-season fixtures.*Recent regular-season results/);
});

test("Matchups shows verified league ledger finals when the short fixture window is empty", t => {
  t.mock.method(Date,"now",()=>Date.parse("2026-12-07T16:00Z"));
  const results=require("../public/data/regular-season-results-2026.json");
  const {standings}=require("../public/data/mls-cache-2026.json");
  const playoff={id:"401937447",phase:"playoffs",completed:true,home:"VAN",away:"SJ",homeScore:4,awayScore:2,date:"2026-12-06T23:30Z"};
  const mobile=render([playoff],{results,standings,season:2026,isMobile:true});
  assert.match(text(mobile),/No upcoming regular-season fixtures/);
  assert.match(text(mobile),/Recent regular-season results/);
  const rows=elements(mobile).filter(e=>e.props?.className==="rh");
  assert.equal(rows.length,20);
  assert.ok(rows.every(row=>row.props.key!==playoff.id));
  assert.ok(rows.some(row=>row.props.key===results.results.at(-1).id));
  assert.ok(rows.every(row=>row.children.some(e=>text(e).includes("Head-to-head"))));
  assert.doesNotMatch(text(render([playoff],{results,standings,season:2025})),/Recent regular-season results/);
});
