const { test } = require("node:test");
const assert = require("node:assert/strict");
const { seasonConfig, divisionFor } = require("../src/season/catalog.js");
const { req } = require("./_engine");
const { standingsView, tableRows } = req("src/ui/standings.mjs");
const { fixturesForClub, sprintFixtures } = req("src/ui/sprint-preview.mjs");
const schedule = require("../public/data/sprint-schedule.json");

const rows = [
  { abbr: "CLB", conf: "Eastern", pts: 51, overall: 83 },
  { abbr: "MIA", conf: "Eastern", pts: 64, overall: 80 },
  { abbr: "STL", conf: "Western", pts: 56, overall: 76 },
];
const compare = (a, b) => b.pts - a.pts;

test("historical standings and the Sprint retain conference filters without 2027–28 divisions", () => {
  for (const id of [2024, 2025, 2026, "2027-sprint"]) {
    const config = seasonConfig(id);
    assert.equal(standingsView(config).label, "Conference");
    assert.ok(!standingsView(config).options.includes("Central"));
    const eastern = tableRows(rows, { config, compare, group: "Eastern", groupOf: r => r.conf });
    assert.deepEqual(eastern.map(r => [r.rank, r.abbr]), [[1, "MIA"], [2, "CLB"]]);
  }
  assert.deepEqual(tableRows([], { config: seasonConfig("2027-sprint"), compare }), []);
});

test("2027–28 division filter never turns a league position into a division rank", () => {
  const id = "2027-28";
  const config = seasonConfig(id);
  assert.deepEqual(standingsView(config).options[0], ["All", "All clubs"]);
  const groupOf = r => divisionFor(id, r.abbr);
  const full = tableRows(rows, { config, compare, groupOf });
  assert.deepEqual(full.map(r => [r.rank, r.abbr]), [[1, "MIA"], [2, "STL"], [3, "CLB"]]);
  const central = tableRows(rows, { config, compare, group: "Central", groupOf, sort: (a, b) => b.overall - a.overall });
  assert.deepEqual(central.map(r => [r.rank, r.abbr]), [[3, "CLB"], [2, "STL"]]);
});

test("no unconfirmed division filter appears in 2028–29", () => {
  assert.deepEqual(standingsView(seasonConfig("2028-29")).options, [["All", "All clubs"]]);
  assert.equal(divisionFor("2028-29", "CLB"), null);
});

test("the published Sprint fixture view has 14 Columbus matches, seven home and seven away", () => {
  const all = sprintFixtures(schedule);
  assert.equal(all.length, 210);
  const crew = fixturesForClub(all, "CLB");
  assert.equal(crew.length, 14);
  assert.equal(crew.filter(f => f.home === "CLB").length, 7);
  assert.equal(crew.filter(f => f.away === "CLB").length, 7);
  assert.deepEqual(sprintFixtures({ ...schedule, season: 2026 }), []);
});
