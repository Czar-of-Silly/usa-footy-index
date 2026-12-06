const { test } = require("node:test");
const assert = require("node:assert/strict");

test("comparison copy distinguishes scheduled club matches and an unknown schedule", async () => {
  const { seasonComparisonNote } = await import("../src/ui/season-comparison.mjs");
  assert.match(seasonComparisonNote("2027-sprint"), /14 regular-season matches per club.*fewer matches/);
  assert.match(seasonComparisonNote("2027-28"), /34 regular-season matches per club/);
  assert.match(seasonComparisonNote(2026), /34 regular-season matches per club/);
  assert.equal(seasonComparisonNote("2028-29"), null);
});

test("goals per 90 preserves measured zero and refuses unknown or no playing time", async () => {
  const { goalsPer90, recordedGoalCount } = await import("../src/ui/season-comparison.mjs");
  assert.equal(goalsPer90(7, 900), 0.7);
  assert.equal(goalsPer90(0, 232), 0);
  for (const g of [null, undefined, "0", NaN, -1, 0.2]) assert.equal(goalsPer90(g, 900), null);
  for (const m of [0, null, -8, NaN, "900"]) assert.equal(goalsPer90(2, m), null);
  assert.equal(recordedGoalCount(0), 0);
});

test("moving a modern season into the archive cannot switch to legacy grading inputs", async () => {
  const { usesLegacyStatsArchive } = await import("../src/ui/season-comparison.mjs");
  const { validatePlayer, preparePlayerForGrading } = await import("../src/grading/prepare-player.mjs");
  const row = { n: "Modern sample", t: "CLB", m: 900, dfp: 20, ftp: 99 };
  for (const season of [2026, "2027-sprint", "2027-28"]) {
    const p = preparePlayerForGrading(validatePlayer(row, { archive: usesLegacyStatsArchive(season) }), 0);
    assert.equal(p.dpas90, 2, season);
    assert.equal(p.ftp90, null, season);
  }
  assert.equal(usesLegacyStatsArchive(2025), true);
  assert.equal(usesLegacyStatsArchive(2024), true);
});

test("expected metrics distinguish a verified season zero from a provider fallback", async () => {
  const { recordedExpectedGoals } = await import("../src/ui/season-comparison.mjs");
  assert.deepEqual(recordedExpectedGoals({ _src:"ESPN", xg:0, xa:0, oxg:0 }),
    { recordedXGoals:null, recordedXAssists:null, recordedOfficialXg:null });
  assert.deepEqual(recordedExpectedGoals({ _src:"ESPN+ASA+MLS", xg:24.99, xa:0, oxg:20 }),
    { recordedXGoals:24.99, recordedXAssists:0, recordedOfficialXg:20 });
});
