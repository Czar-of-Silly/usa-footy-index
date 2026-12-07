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
  const raw = { m: 89, games: 2, matchLog: [{ mins: 89, source: "MLS", yc: null }], matchLogCoverage: { status: "partial", observed: 1, expected: 2 } };
  const player = playerDisplayMetrics(raw, true);
  assert.equal(player.games, 2);
  assert.deepEqual(player.matchLog, raw.matchLog);
  assert.deepEqual(player.matchLogCoverage, raw.matchLogCoverage);
  const unsourced = playerDisplayMetrics({ ...raw, matchLog:[{mins:90,source:"ESPN"}] }, true);
  assert.equal(unsourced.matchLog[0].mins,null,"an old or fallback box score cannot reintroduce guessed minutes");
});

test("match completeness uses visible rows and a verified appearance denominator", async () => {
  const { matchLogSummary } = await helpers;
  const rows = n => Array.from({ length: n }, () => ({}));
  const player = (logged, expected) => ({ matchLog: rows(logged), matchLogCoverage: { observed: logged, expected } });
  assert.equal(matchLogSummary(player(31, 31)).title, "31 of 31 matches logged");
  assert.equal(matchLogSummary(player(7, 12)).kind, "partial");
  assert.equal(matchLogSummary(player(7, 12)).title, "7 of 12 matches logged");
  assert.equal(matchLogSummary(player(0, 16)).kind, "missing");
  assert.equal(matchLogSummary(player(0, 16)).title, "0 of 16 matches logged");
  assert.equal(matchLogSummary(player(0, 0)).kind, "none");
  assert.equal(matchLogSummary(player(3, null)).title, "3 matches logged");
  assert.match(matchLogSummary(player(3, null)).detail, /could not be verified/);
  assert.equal(matchLogSummary(player(1, null)).title, "1 match logged");
  assert.equal(matchLogSummary(player(0, null)).kind, "unknown");
  assert.equal(matchLogSummary(player(3, 2)).kind, "unknown");
  assert.equal(matchLogSummary({ games: 31, matchLog: rows(7) }).title, "7 matches logged");
  assert.equal(matchLogSummary({ matchLog: rows(7), matchLogCoverage: { observed: 31, expected: 31 } }).title, "7 of 31 matches logged");
  assert.equal(matchLogSummary({ matchLog: [] }, { archive: true }).kind, "archive");
});

test("legacy archive discipline zeros are not source-reported counts", async () => {
  const { playerDisplayMetrics } = await helpers;
  const legacy = { fl: 0, yc: 0, rc: 0 };
  assert.deepEqual(
    [playerDisplayMetrics(legacy, false).fouls, playerDisplayMetrics(legacy, false).yellowCards, playerDisplayMetrics(legacy, false).redCards],
    [null, null, null],
  );
  const sourced = playerDisplayMetrics({ ...legacy, matchLogCoverage: { expected: null } }, false);
  assert.deepEqual([sourced.fouls, sourced.yellowCards, sourced.redCards], [0, 0, 0]);
});

test("plain spellings find non-decomposing Latin letters without renaming profiles", async () => {
  const { searchPlayers } = await helpers;
  const players = [{name:"Przemysław Płacheta"}, {name:"Møller"}, {name:"Straße"}, {name:"Ægir"}];
  const cases = [
    ["Placheta",0], ["PŁACHETA",0], ["Przemyslaw Placheta",0], ["moller",1], ["strasse",2], ["aegir",3],
  ];
  for (const [term,index] of cases) assert.deepEqual(searchPlayers(players,term,8),[players[index]]);
  assert.equal(players[0].name,"Przemysław Płacheta");
});

test("shot display distinguishes verified zero, partial coverage and unknown counts", async () => {
  const { formatShots } = await helpers;
  assert.equal(formatShots({shots: 67, shotsOnTarget: 30}), "67/30");
  assert.equal(formatShots({shots: 0, shotsOnTarget: 0}), "0/0");
  assert.equal(formatShots({shots: 12, shotsOnTarget: null}), "12/—");
  assert.equal(formatShots({shots: null, shotsOnTarget: 2}), "—/2");
  assert.equal(formatShots({shots: NaN, shotsOnTarget: "0"}), "—");
});
