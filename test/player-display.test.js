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

test("unplayed and unknown minutes stay distinct and both fail player pool filters", async () => {
  const { playerDisplayMetrics, hasPlayed } = await helpers;
  const zero = playerDisplayMetrics({ m: 0 }, true);
  const missing = playerDisplayMetrics({}, true);
  assert.equal(zero.mins, 0);
  assert.equal(missing.mins, null);
  assert.ok(!hasPlayed(zero) && !hasPlayed(missing));
  assert.ok(hasPlayed(playerDisplayMetrics({ m: 725 }, true), 600));
  assert.ok(!hasPlayed(playerDisplayMetrics({ m: 425 }, true), 600));
});

test("site exposes measured Opta counts rather than legacy aliases or invented zero", async () => {
  const { playerDisplayMetrics } = await helpers;
  const raw = { dfp: 447, nut: 0, prgp: 117, ftp: 222, prgc: 298, drb: 498, yc: 0, rc: null };
  const current = playerDisplayMetrics(raw, true);
  assert.equal(current.difficultPasses, 447);
  assert.equal(current.nutmegs, 0);
  assert.equal(current.yellowCards, 0);
  assert.equal(current.redCards, null);
  for (const metric of ["prgp", "ftp", "prgc", "drb", "progressivePasses", "takeOns"]) {
    assert.ok(!(metric in current));
  }
  const unknown = playerDisplayMetrics({ ...raw, dfp: undefined, nut: undefined }, true);
  assert.equal(unknown.difficultPasses, null);
  assert.equal(unknown.nutmegs, null);
  const archive = playerDisplayMetrics(raw, false);
  assert.equal(archive.difficultPasses, null);
  assert.equal(archive.nutmegs, null);
});

test("player match-log coverage preserves incomplete observations and official appearances", async () => {
  const { playerDisplayMetrics } = await helpers;
  const raw = { m: 89, games: 2, matchLog: [{ mins: 89, yc: null }], matchLogCoverage: { status: "partial", observed: 1, expected: 2 } };
  const player = playerDisplayMetrics(raw, true);
  assert.equal(player.games, 2);
  assert.deepEqual(player.matchLog, raw.matchLog);
  assert.deepEqual(player.matchLogCoverage, raw.matchLogCoverage);
});
