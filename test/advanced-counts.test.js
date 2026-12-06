const { test } = require("node:test");
const assert = require("node:assert/strict");
const { MLS_REGULAR_SEASON } = require("../src/data/current-scoring.js");
const { currentAdvancedCounts } = require("../src/data/advanced-counts.js");

const mls = { competition_id: MLS_REGULAR_SEASON, season_id: "MLS-SEA-1" };
const row = (team_id, stats = {}) => ({ ...mls, player_id: "p1", team_id, season: 2026, ...stats });
const score = (stints, legacy, season = 2026) => currentAdvancedCounts({
  meta: mls, scoringStints: { p1: stints }, players: { p1: legacy },
}, season, "p1");

test("exposes measured Opta counts including zero, never proxies for separate stats", () => {
  assert.deepEqual(score([row("A", { adv_difficult_passes: 447, nutmegs: 0 })]), {
    dfp: 447, mlsDifficultPasses: 447, nut: 0, prgp: null, ftp: null, prgc: null, drb: null,
  });
});

test("adds verified club stints and counts duplicate identical records once", () => {
  const a = row("A", { adv_difficult_passes: 20, nutmegs: 1 });
  const b = row("B", { adv_difficult_passes: 40, nutmegs: 2 });
  assert.deepEqual([score([a, b, a]).dfp, score([a, b, a]).nut], [60, 3]);
  assert.equal(score([a, row("A", { ...a, adv_difficult_passes: 30 })]).dfp, null);
  assert.equal(score([a, row("B", { ...b, season: 2025 })]).nut, null);
});

test("allows legacy first-club values only for one proven identical stint", () => {
  const single = row("A");
  const legacy = row("A", { adv_difficult_passes: 70, nutmegs: 2 });
  assert.equal(score([single], legacy).dfp, 70);
  assert.equal(score([single], { ...legacy, team_id: "B" }).dfp, null);
  assert.equal(score([single, row("B")], legacy).dfp, null);
  assert.equal(score([{ ...single, adv_difficult_passes: null }], legacy).dfp, null);
});

test("rejects malformed counts, identity, and wrong seasons", () => {
  assert.equal(score([row("A", { adv_difficult_passes: "105", nutmegs: -1 })]).dfp, null);
  assert.equal(score([row("A", { adv_difficult_passes: "105", nutmegs: -1 })]).nut, null);
  assert.equal(score([row("A", { adv_difficult_passes: 12 })], null, 2025).dfp, null);
  assert.equal(score([row("A", { player_id: "p2", nutmegs: 4 })]).nut, null);
  assert.equal(score([]).dfp, null);
});
