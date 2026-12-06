// A provider total must retain its meaning and magnitude throughout the canonical grading path.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const E = require("./_engine").load();
const raw = (over = {}) => ({ n: "Player", t: "CLB", p: "DF", m: 2700, ...over });
const prepare = (rows, archive = false) => rows.map(r => E.validatePlayer(r, { archive })).map(E.preparePlayerForGrading);

test("full-season recorded totals survive validation and feed per-90 rates without old caps", () => {
  const [messi, cubas] = prepare([
    raw({ n: "Leo Messi", xg: 24.99, sh: 183, so: 75 }),
    raw({ n: "Andrés Cubas", tk: 110, tkw: 64 }),
  ]);
  assert.deepEqual([messi.raw.xg, messi.raw.sh, messi.raw.so], [24.99, 183, 75]);
  assert.equal(messi.xg90, 24.99 / 30);
  assert.equal(cubas.raw.tk, 110);
  assert.equal(cubas.tk90, 110 / 30);
  assert.equal(cubas.tkwPct, 64 / 110);
  assert.equal(prepare([raw({ xg: 26.7523, sh: 157 })], true)[0].raw.xg, 26.7523);
});

test("invalid totals are unavailable, but zero remains a recorded total", () => {
  for (const value of [null, undefined, "", "12", Infinity, NaN, -1]) {
    const { raw: r } = prepare([raw({ xg: value, xa: value, sh: value, so: value, tk: value, tkw: value })])[0];
    assert.deepEqual([r.xg, r.xa, r.sh, r.so, r.tk, r.tkw], Array(6).fill(null));
  }
  const { raw: r } = prepare([raw({ xg: 0, xa: 0, sh: 0, so: 0, tk: 0, tkw: 0 })])[0];
  assert.deepEqual([r.xg, r.xa, r.sh, r.so, r.tk, r.tkw], Array(6).fill(0));
  assert.equal(E.validatePlayer(raw({ sh: 1.5 })).sh, null, "event counts must be integers");
});

test("old and regenerated current cache shapes produce identical grades without alias proxies", () => {
  const rows = Array.from({ length: 12 }, (_, i) => raw({
    n: "Player " + i, p: i < 4 ? "GK" : "DF", pp: 65 + i,
    gs: i / 10, dfp: i * 9, mlsDifficultPasses: i * 9, nut: i,
    xp: i / 3, prgp: i * 9, ftp: i * 9, prgc: i, drb: i,
  }));
  const before = prepare(rows);
  const after = prepare(rows.map(r => ({ ...r, prgp: null, ftp: null, prgc: null, drb: null })));
  for (const p of [...before, ...after]) {
    assert.deepEqual([p.raw.prgp, p.raw.ftp, p.raw.prgc, p.raw.drb, p.ftp90, p.drb90, p.archiveGkFtp90], Array(7).fill(null));
    assert.equal(p.raw.mlsDifficultPasses, p.raw.nut * 9);
  }
  assert.deepEqual(E.computeGrades(before), E.computeGrades(after));
});

test("historic measured final-third passes and dribbles still register, not the old duplicate aliases", () => {
  const rows = Array.from({ length: 9 }, (_, i) => raw({
    n: "Player " + i, p: i < 3 ? "GK" : "DF", pp: 80,
    ftp: i * 8, drb: i * 4, prgp: 100 - i, prgc: 99 - i,
  }));
  const players = prepare(rows, true);
  const graded = E.computeGrades(players);
  assert.equal(players[2].archiveGkFtp90, 16 / 30, "uses the real final-third count, not prgp");
  assert.equal(players[8].drb90, 32 / 30, "uses the real successful-dribble count");
  assert.ok(graded.p2.passing > graded.p0.passing, "archive fallback GK distribution has measured final-third passes");
  assert.ok(graded.p8.passing > graded.p3.passing, "archive outfield passing includes measured final-third passes");
  assert.ok(graded.p8.carrying > graded.p3.carrying, "archive carrying includes measured successful dribbles");
  assert.deepEqual(graded, E.computeGrades(prepare(rows.map(r => ({ ...r, prgp: 600, prgc: 800 })), true)));
  const current = E.computeGrades(prepare(rows));
  assert.equal(current.p2.passing, current.p0.passing, "current fallback uses only measured completion here");
  assert.equal(current.p8.carrying, current.p3.carrying, "no current synthetic dribble boost");
});

test("missing and zero minutes do not become invented appearances", () => {
  const [unknown, zero] = prepare([raw({ m: undefined }), raw({ m: 0 })]);
  assert.equal(unknown.raw.m, null);
  assert.equal(zero.raw.m, 0);
  for (const p of [unknown, zero]) {
    assert.equal(p.n90s, 0);
    assert.equal(p.xg90, 0, "unrated preparation does not divide by zero");
    assert.ok(!(p.raw.m >= 1), "excluded by the existing grading eligibility gate");
  }
});

test("large official per-season totals, signed ASA components, and 100% completion stay intact", () => {
  const valid = { prs: 1012, kp: 95, arl: 109, mlsAerialsWon: 109, mlsAerialsTotal: 219,
    fl: 67, passPerf: 83.5, mlsPassingPerformance: -72.4, gs: 5.27, gp: -4.09, gdr: 6.09, gi: 9.71,
    intc: 98, dist: 404, pp: 100, xpp: 100, esc: 1, mlsPassesPct: 100 };
  const [p] = prepare([raw(valid)]);
  for (const [key, value] of Object.entries(valid)) assert.equal(p.raw[key], value, key);
  assert.equal(p.pc, 100);
  assert.equal(p.prs90, 1012 / 30);
  assert.equal(p.kp90, 95 / 30);
  assert.equal(p.arl90, 109 / 30);
  assert.equal(p.aerWonRate, 109 / 219);
  assert.equal(p.passPerfV, 83.5);
  assert.equal(p.gdrV, 6.09 / 30);
  assert.equal(p.pga, -4.09 / 30);
  assert.equal(p.tga, (5.27 - 4.09 + 6.09 + 9.71) / 30);
});

test("archive retains recorded SofaScore totals and unsupported proxy fields stay null", () => {
  const [p] = prepare([raw({ ftp: 1013, drb: 101, arl: 314, kp: 123, pp: 100, esc: 2 })], true);
  assert.equal(p.ftp90, 1013 / 30);
  assert.equal(p.archiveGkFtp90, 1013 / 30);
  assert.equal(p.drb90, 101 / 30);
  assert.equal(p.arl90, 314 / 30);
  assert.equal(p.raw.kp, 123);
  assert.equal(p.raw.esc, 0, "impossible unscaled escape percentage is rejected");
  for (const [v, expected] of [[17, 17], [0, 0], [101, 75], [-1, 75], [Infinity, 75]]) {
    assert.equal(E.validatePlayer(raw({ pp: v })).pp, expected);
  }
});

test("current Passing retains its measured difficult-pass term without affecting Carrying", () => {
  const rows = Array.from({ length: 8 }, (_, i) => raw({ n: "P" + i, pp: 80, dfp: i * 50, ftp: 5000 - i }));
  const players = prepare(rows);
  const scores = E.computeGrades(players);
  assert.equal(players[7].dpas90, 350 / 30);
  assert.equal(players[7].ftp90, null);
  assert.ok(scores.p7.passing > scores.p0.passing);
  assert.equal(scores.p7.carrying, scores.p0.carrying);
  assert.equal(prepare([raw({ dfp: 0 })])[0].dpas90, 0);
  assert.equal(prepare([raw({ dfp: null, mlsDifficultPasses: 250 })])[0].dpas90, null, "canonical unavailable wins");
  assert.equal(prepare([raw({ mlsDifficultPasses: 250 })])[0].dpas90, 250 / 30, "older official name is supported");
  assert.equal(prepare([raw({ ftp: 250 })])[0].dpas90, null, "never uses the old alias");
});
