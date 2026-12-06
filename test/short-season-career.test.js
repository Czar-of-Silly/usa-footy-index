const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { careerScoringRates, comparabilityWarning, seasonScheduleContext } = require("../src/analytics/archive.mjs");
const { PUBLISHED_SEASONS } = require("../src/season/catalog.js");

test("schedule context is separate from player production and pending feeds", () => {
  assert.deepEqual(PUBLISHED_SEASONS, [2026, 2025, 2024]);
  assert.deepEqual(seasonScheduleContext("2027-sprint"), { matches: 14, short: true, text: "14 scheduled Sprint matches" });
  assert.deepEqual(seasonScheduleContext("2027-28"), { matches: 34, short: false, text: "34 scheduled regular-season matches" });
  assert.equal(seasonScheduleContext("2028-29"), null);
  assert.equal(seasonScheduleContext(2027), null);
  assert.equal(comparabilityWarning(["2027-sprint"], "2027-28"), null, "don't invent Opta coverage gaps for future archives");
  assert.match(comparabilityWarning([2024, "2027-sprint"], "2027-28").detail, /^2024 is /);
});

test("per-90 uses actual minutes and preserves zero without guessing unknown assists", () => {
  assert.deepEqual(careerScoringRates({ goals: 9, assists: 0, mins: 1080 }), { goals90: 0.75, assists90: 0 });
  assert.deepEqual(careerScoringRates({ goals: 9, assists: 99, assistsKnown: false, mins: 1080 }), { goals90: 0.75, assists90: null });
  assert.deepEqual(careerScoringRates({ goals: 1, assists: 0, mins: 0 }), { goals90: null, assists90: null });
  assert.deepEqual(careerScoringRates({ goals: null, assists: "7", mins: 900 }), { goals90: null, assists90: null });
});

test("rendered career panel compares short and full seasons without manufacturing totals", async () => {
  const { outputFiles } = await require("esbuild").build({
    entryPoints: [path.join(__dirname, "../src/components/career.jsx")], bundle: true, format: "cjs", write: false,
  });
  const module = { exports: {} };
  const Fragment = Symbol("Fragment");
  const React = { Fragment, createElement: (tag, props, ...children) =>
    typeof tag === "function" ? tag({ ...props, children }) : { tag, props, children } };
  vm.runInNewContext(outputFiles[0].text, { module, exports: module.exports, React });
  const { CareerAtAGlance } = module.exports;
  const text = node => node == null || node === false ? "" : Array.isArray(node) ? node.map(text).join("") :
    typeof node === "object" ? text(node.children) : String(node);
  const walk = (node, tag) => !node || typeof node !== "object" ? [] : Array.isArray(node) ? node.flatMap(n => walk(n, tag)) :
    [...(node.tag === tag ? [node] : []), ...walk(node.children, tag)];
  const full = { year: 2026, team: "CLB", mins: 2700, overall: 76, goals: 18, assists: 0, assistsKnown: true, passing: 65 };
  const sprint = { year: "2027-sprint", team: "CLB", mins: 1080, overall: 80, goals: 9, assists: 999, assistsKnown: false, passing: 85 };
  const byYear = [2025, 2026, "2027-sprint"];
  const panel = CareerAtAGlance({ player: { name: "Synthetic fixture" }, history: [sprint, full], allSeasons: byYear,
    currentSeason: "2027-sprint", viewingSeason: "2027-sprint" });
  const body = walk(panel, "tbody")[0];
  const rows = walk(body, "tr");
  assert.equal(rows.length, 3);
  assert.match(text(rows[0]), /2025.*Not in the record/);
  assert.match(text(rows[1]), /2026.*34 scheduled regular-season matches/);
  assert.match(text(rows[2]), /2027 Sprint.*14 scheduled Sprint matches.*VIEWING/);
  assert.deepEqual(walk(rows[1], "td").slice(4, 9).map(text), ["2700", "18", "0", "0.60", "0.00"]);
  assert.deepEqual(walk(rows[2], "td").slice(4, 9).map(text), ["1080", "9", "—", "0.75", "—"]);
  const rendered = text(panel);
  assert.match(rendered, /Viewing 2027 Sprint: 14 scheduled Sprint matches/);
  assert.match(rendered, /Best grade80.*2027 Sprint · 14 scheduled Sprint matches/);
  assert.match(rendered, /Most minutes2,700.*2026 · 34 scheduled regular-season matches/);
  assert.match(rendered, /not a direct measure of ability changes/);
  assert.doesNotMatch(rendered, /999/);

  const prior = CareerAtAGlance({ history: [full], allSeasons: [2026], currentSeason: 2026, viewingSeason: 2026 });
  assert.doesNotMatch(text(prior), /G \/ 90|Sprint|scheduled regular-season matches/, "existing seasons don't get a fictitious comparison");
});
