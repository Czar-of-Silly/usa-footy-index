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
  React: { createElement: (tag, props, ...children) => ({ tag, props, children }) },
});
const { MatchupsView } = moduleStub.exports;
const elements = node => Array.isArray(node) ? node.flatMap(elements)
  : node && typeof node === "object" ? [node, ...elements(node.children)] : [];
const text = node => Array.isArray(node) ? node.map(text).join(" ")
  : node && typeof node === "object" ? text(node.children) : typeof node === "string" ? node : "";
const render = matches => MatchupsView({ matches, teams: [], logos: {}, isMobile: false });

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
