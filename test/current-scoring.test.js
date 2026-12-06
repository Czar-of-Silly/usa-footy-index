const { test } = require("node:test");
const assert = require("node:assert/strict");
const { MLS_REGULAR_SEASON, currentScoring, retainMissingPlayers, uniqueRosterPlayers } = require("../src/data/current-scoring");
const id = "MLS-OBJ-test";
const meta = { competition_id: MLS_REGULAR_SEASON, season_id: "MLS-SEA-0001KA" };
const stint = (team_id, goals, assists, fields) => ({
  ...meta, player_id: id, season: 2026, team_id, goals, assists,
  second_assists: 21, first_and_second_assists: 22, ...fields,
});
const cache = (...rows) => ({ meta, scoringStints: { [id]: rows } });

test("2026 official primary contributions cover name misses and preserve a real zero", () => {
  assert.deepEqual(currentScoring(cache(stint("A", 26, 12)), 2026, id), { g: 26, as: 12 });
  assert.deepEqual(currentScoring(cache(stint("A", 0, 0)), 2026, id, { goals: 2, assists: 3 }), { g: 0, as: 0 });
});

test("sums across verified club stints but does not double count a repeated row", () => {
  const a = stint("A", 10, 3), b = stint("B", 9, 3);
  assert.deepEqual(currentScoring(cache(a, a, b), 2026, id), { g: 19, as: 6 });
  assert.deepEqual(currentScoring(cache(a, stint("A", 8, 1)), 2026, id), { g: null, as: null });
});

test("rejects wrong identity, season and competition; missing isn't zero", () => {
  assert.deepEqual(currentScoring(cache(stint("A", 12, 9)), 2025, id), { g: null, as: null });
  assert.deepEqual(currentScoring(cache(stint("A", 12, 9, { player_id: "wrong" })), 2026, id), { g: null, as: null });
  assert.deepEqual(currentScoring(cache(stint("A", 12, 9, { competition_id: "playoffs" })), 2026, id, { goals: 0 }), { g: 0, as: null });
  assert.deepEqual(currentScoring(cache(stint("A", 3, null)), 2026, id, { assists: 4 }), { g: 3, as: 4 });
  assert.deepEqual(currentScoring({ meta, players: { [id]: stint("A", 8, 1) } }, 2026, id), { g: null, as: null });
});

test("canonical IDs stop a renamed active player from being retained as a duplicate", () => {
  const arias = { n: "Juan José Arias", t: "RSL", sportecId: "MLS-OBJ-000CLO", m: 544 };
  const old = { ...arias, n: "Juan Jose Arias", departed: true, missingRuns: 14 };
  const sameNameDifferentPlayer = { ...arias, sportecId: "different" };
  assert.deepEqual(retainMissingPlayers([arias], [old, sameNameDifferentPlayer, sameNameDifferentPlayer]), [
    { ...sameNameDifferentPlayer, missingRuns: 1 },
  ]);
  assert.deepEqual(retainMissingPlayers([arias, sameNameDifferentPlayer], [old]), []);
});

test("only same-ID and same-club roster rows deduplicate", () => {
  const a = { sportecId: id, clubAbbr: "A", displayName: "Name" };
  const b = { ...a, clubAbbr: "B" };
  const c = { ...a, sportecId: "another" };
  const d = { ...a, sportecId: null };
  assert.deepEqual(uniqueRosterPlayers([a, { ...a }, b, c, d, d]), [a, b, c, d, d]);
});
