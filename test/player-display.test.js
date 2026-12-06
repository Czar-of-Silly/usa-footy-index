const { test } = require("node:test");
const assert = require("node:assert/strict");

const helpers = import("../src/ui/player-display.mjs");

test("player search folds accents without changing the displayed name", async () => {
  const { searchPlayers } = await helpers;
  const player = { name: "Dénis Bouanga", team: "LAFC", teamName: "Los Angeles FC" };
  const players = [{ name: "Other" }, player];
  for (const query of ["Denis Bouanga", "De\u0301nis Bouanga", "  DÉNIS  ", "lafc", "los angeles"]) {
    assert.deepEqual(searchPlayers(players, query, 8), [player]);
  }
  assert.deepEqual(searchPlayers(players, " D ", 8), []);
  assert.deepEqual(searchPlayers(players, "Denis Bouanga", 0), []);
});

test("player ages retain only source precision and unknowns are omitted from average", async () => {
  const { sourceAge, meanKnownAge } = await helpers;
  assert.equal(sourceAge(32), 32);
  assert.equal(sourceAge(29.6), 29.6);
  for (const unknown of [null, undefined, 0, NaN, Infinity]) {
    assert.equal(sourceAge(unknown), null);
  }
  assert.equal(meanKnownAge([{ age: 32 }, { age: 29.6 }, { age: null }, { age: 0 }]), "30.8");
  assert.equal(meanKnownAge([{ age: null }]), null);
  assert.equal(meanKnownAge([]), null);
});
