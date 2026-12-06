const { test } = require("node:test");
const assert = require("node:assert/strict");
const { CURRENT_SEASON, PUBLISHED_SEASONS, UPCOMING_SEASONS, DIVISIONS_2027_28, seasonConfig, divisionFor } = require("../src/season/catalog.js");

test("the published default and all provider scopes stay on 2026 across January 1", () => {
  assert.equal(CURRENT_SEASON, 2026);
  assert.deepEqual(PUBLISHED_SEASONS, [2026, 2025, 2024]);
  assert.equal(seasonConfig(CURRENT_SEASON).providers.espn.scoreDates, "2026");
  assert.equal(seasonConfig(CURRENT_SEASON).providers.opta.seasonId, "MLS-SEA-0001KA");
  assert.equal(seasonConfig(CURRENT_SEASON).providers.asa.seasonName, 2026);
});

test("Sprint and the two cross-calendar seasons are separate unpublished keys", () => {
  assert.deepEqual(UPCOMING_SEASONS, ["2027-sprint", "2027-28", "2028-29"]);
  for (const key of UPCOMING_SEASONS) {
    assert.equal(seasonConfig(key).id, key);
    assert.equal(seasonConfig(key).providers, null);
    assert.ok(!PUBLISHED_SEASONS.includes(key));
  }
  for (const key of [2027, "2027", " 2027-28 ", "2027/28", ["2027-28"], "../2027-28"]) assert.equal(seasonConfig(key), null);
  assert.equal(seasonConfig("2027-sprint").regularSeasonMatches, 14);
  assert.equal(seasonConfig("2027-sprint").table, "conferences");
  assert.equal(seasonConfig("2027-28").regularSeasonMatches, 34);
  assert.equal(seasonConfig("2027-28").table, "single-table");
  assert.equal(seasonConfig("2028-29").kind, "standard");
});

test("five published 2027–28 divisions each contain six distinct existing clubs", async () => {
  const { MLS_TEAMS } = await import("../src/data/teams.mjs");
  const entries = Object.values(DIVISIONS_2027_28);
  assert.equal(entries.length, 5);
  assert.ok(entries.every(teams => teams.length === 6));
  assert.deepEqual(entries.flat().sort(), MLS_TEAMS.map(t => t.abbr).sort());
  assert.equal(divisionFor("2027-28", "CLB"), "Central");
  assert.equal(divisionFor("2027-28", "SEA"), "Northwest");
  assert.equal(divisionFor("2027-28", "LA"), "Southwest");
  for (const id of [2026, "2027-sprint", "2028-29"]) assert.equal(divisionFor(id, "CLB"), null);
});

test("rank and news artifacts cannot leak between the Sprint and standard seasons", () => {
  const { auxiliarySeasonMatches } = require("../src/season/catalog.js");
  assert.equal(auxiliarySeasonMatches({}, 2026), true);
  assert.equal(auxiliarySeasonMatches({}, "2027-sprint"), false);
  assert.equal(auxiliarySeasonMatches({ season: 2026 }, "2027-sprint"), false);
  assert.equal(auxiliarySeasonMatches({ season: "2027-sprint" }, "2027-28"), false);
  assert.equal(auxiliarySeasonMatches({ season: "2027-28" }, "2028-29"), false);
  assert.equal(auxiliarySeasonMatches({ season: "2027-28" }, "2027-28"), true);
});

test("the pregame Sprint export is fixture-only, conference-only and balanced", async () => {
  const { MLS_TEAMS } = await import("../src/data/teams.mjs");
  const { sprintFixtures } = require("../scripts/fetch-sprint-schedule.js");
  const { season, fixtures } = require("../public/data/sprint-schedule.json");
  assert.equal(season, "2027-sprint");
  const scope = seasonConfig(season).scheduleProviders.espn;
  const events = fixtures.map(f => ({ id:f.id, date:f.date, season:{year:scope.year,type:scope.seasonType,slug:scope.slug},
    competitions:[{competitors:[{homeAway:"home",team:{abbreviation:f.home}},{homeAway:"away",team:{abbreviation:f.away}}]}] }));
  assert.deepEqual(sprintFixtures({events}, MLS_TEAMS), fixtures);
  assert.deepEqual(sprintFixtures({events:[...events, {...events[0], season:{...events[0].season,slug:"regular-season"}}]}, MLS_TEAMS), fixtures);
  assert.throws(() => sprintFixtures({ events: events.slice(1) }, MLS_TEAMS), /210/);
  assert.throws(() => sprintFixtures({ events: [...events, events[0]] }, MLS_TEAMS), /duplicate/);
  assert.equal(fixtures.filter(f=>f.home==="CLB").length,7);
  assert.equal(fixtures.filter(f=>f.away==="CLB").length,7);
});

test("the completed record stops claiming a live feed window at the ET rollover", () => {
  const { feedWindowContains } = require("../src/season/catalog.js");
  assert.equal(feedWindowContains(2026, "2027-01-01T04:59:59Z"), true);
  assert.equal(feedWindowContains(2026, "2027-01-01T05:00:00Z"), false);
  assert.equal(feedWindowContains("2027-sprint", "2027-02-20T00:00:00Z"), false);
  assert.equal(feedWindowContains(2026, null), false);
});
