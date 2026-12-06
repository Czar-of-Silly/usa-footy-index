const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { completedEspnRegularSeasonGames, espnBoxscoreHealth, hasEspnAppearance, hasEspnPlayerStats, measureEspnBoxscores } = require("../src/data/source-health");

test("season scoreboard selects unique completed regular-season games only", () => {
  const event = (id, slug = "regular-season", completed = true) => ({
    id, season: { year: 2026, slug }, competitions: [{ status: { type: { completed } } }],
  });
  const data = { events: [event("one"), event("one"), event("playoff", "playoffs"), event("upcoming", "regular-season", false)] };
  assert.deepEqual(completedEspnRegularSeasonGames(data, 2026, 1000), ["one"]);
  assert.throws(() => completedEspnRegularSeasonGames(data, 2026, 4), /Incomplete/);
  assert.throws(() => completedEspnRegularSeasonGames({ events: [{}] }, 2026, 1000), /Incomplete/);
});

test("an ESPN All-Star event mislabeled regular-season is not a league match", () => {
  const event = (id, teams) => ({ id, season:{year:2026,slug:"regular-season"}, competitions:[{
    status:{type:{completed:true}}, competitors:teams.map(id=>({team:{id}})),
  }] });
  const data={ events:[event("league",["10","20"]),event("all-star",["100","200"]),event("bad",["10","10"])] };
  assert.deepEqual(completedEspnRegularSeasonGames(data,2026,1000,new Set(["10","20"])),["league"]);
});

test("unused bench players have stats arrays but no boxscore appearance", () => {
  const appearance = (value, attrs) => ({ ...attrs, athlete: { displayName: "Player" }, stats: [{ name: "appearances", value }] });
  const unused = appearance(0, { starter: false, subbedIn: false });
  const played = appearance(1, { starter: false, subbedIn: true });
  assert.equal(hasEspnAppearance(unused), false);
  assert.equal(hasEspnAppearance(played), true);
  assert.equal(hasEspnPlayerStats([unused]), false);
  assert.equal(hasEspnPlayerStats([unused, played]), true);
});

test("zero, partial, failed discovery and unrecorded coverage aren't healthy", () => {
  for (const coverage of [[0, 0, 0], [12, 0, 0], [12, 11, 0], [12, 12, 1]]) {
    const health = espnBoxscoreHealth(measureEspnBoxscores(...coverage));
    assert.equal(health.status, "degraded");
    assert.match(health.warning, /match stats are incomplete/);
  }
  assert.equal(espnBoxscoreHealth(null).status, "unknown");
  assert.equal(espnBoxscoreHealth(measureEspnBoxscores(12, 12, 0)).warning, null);
});

test("pipeline status entry point publishes degraded boxscores and does not block usable cache", t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "pipeline-coverage-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.mkdirSync(path.join(cwd, "public/data"), { recursive: true });
  const generated = "2026-12-04T05:00:00Z";
  const sourceCoverage = { espnBoxscores: measureEspnBoxscores(511, 0, 0) };
  const write = (file, obj) => fs.writeFileSync(path.join(cwd, "public/data", file), JSON.stringify(obj));
  write("mls-cache.json", { generated, dataSources: ["ESPN", "ASA", "MLS Official (Opta)"], sourceCoverage });
  write("articles.json", [{ created: generated, status: "approved" }]);
  const summary = path.join(cwd, "summary");
  const proc = spawnSync(process.execPath, [path.resolve(__dirname, "../write-pipeline-status.js")], {
    env: { ...process.env, GITHUB_STEP_SUMMARY: summary, ASKCTX_OUTCOME: "success", ARTICLES_OUTCOME: "success", MV_OUTCOME: "success" },
    cwd, encoding: "utf8",
  });
  assert.equal(proc.status, 0, proc.stderr);
  assert.match(proc.stdout, /::warning title=ESPN player boxscores::.*0 of 511/);
  assert.match(fs.readFileSync(summary, "utf8"), /⚠️ ESPN player boxscores: 0 of 511/);
  const status = JSON.parse(fs.readFileSync(path.join(cwd, "public/data/pipeline-status.json"), "utf8"));
  assert.deepEqual(status.sourceCoverage, sourceCoverage);
  assert.equal(status.steps.articles, "ok");
});
