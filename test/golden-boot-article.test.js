const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { goldenBootBrief, isGoalRace } = require("../src/editorial/golden-boot.js");

const fixture = { players: [
  { n: "Sam Surridge", t: "NSH", g: 21 },
  { n: "Leo Messi", t: "MIA", g: 26, m: 400, departed: true },
  { n: "Petar Musa", t: "DAL", g: 22, m: 3000 },
  { n: "Unknown", t: "MIA", g: null },
] };

test("Golden Boot copy uses exact goal totals and only claims the margin on the correct player", () => {
  const article = goldenBootBrief(fixture, null, "first-run");
  assert.equal(article.status, "approved");
  assert.equal(article.headline, "Leo Messi leads with 26 goals");
  assert.equal(article.dek, "Leo Messi has 26 goals, 4 clear of Petar Musa.");
  assert.match(article.body, /Petar Musa \(DAL\): 22; Sam Surridge \(NSH\): 21/);
  assert.equal(goldenBootBrief(fixture, article, "later-run").created, "first-run");
  const generated = "2026-12-06T00:57:24.891Z";
  assert.equal(goldenBootBrief({ ...fixture, generated }, article, "later-run").created, generated);
});

test("tied scoring leaders are described as sharing the lead, not as an outright winner", () => {
  const tied = { players: [...fixture.players, { n: "Brian White", t: "VAN", g: 26 }] };
  const article = goldenBootBrief(tied, null, "first-run");
  assert.equal(article.headline, "Scoring lead tied at 26 goals");
  assert.match(article.dek, /Brian White and Leo Messi share the scoring lead/);
  assert.equal(goldenBootBrief({ players: [{ n: "Player", g: 0 }] }, null, "first-run"), null);
});

test("article generator refreshes Golden Boot even without an API key and removes obsolete briefs", t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "usfi-articles-"));
  t.after(() => fs.rmSync(cwd, { force:true, recursive:true }));
  const dir = path.join(cwd, "public", "data");
  fs.mkdirSync(dir, { recursive:true });
  fs.writeFileSync(path.join(dir, "mls-cache.json"), JSON.stringify(fixture));
  const out = path.join(dir, "articles.json");
  const standings = { headline: "Nashville leads the East", kicker: "Standings", status: "approved" };
  fs.writeFileSync(out, JSON.stringify([
    { headline: "Musa leads at 22", kicker: "Golden Boot · Race", status: "approved" },
    { headline: "Wrong scoring race", kicker: "Stat Race · Golden Boot", status: "pending" },
    standings,
  ]));
  const script = path.resolve(__dirname, "../generate-articles.js");
  const env = { ...process.env, ANTHROPIC_API_KEY: "", TEST_MODE: "" };
  execFileSync(process.execPath, [script], { cwd, env });
  const result = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(result.filter(isGoalRace).length, 1);
  assert.equal(result[0].headline, "Leo Messi leads with 26 goals");
  assert.deepEqual(result[1], standings);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "article-gen-status.json"))).reason, "no-key");
  execFileSync(process.execPath, [script], { cwd, env: { ...env, TEST_MODE: "1" } });
  const withDraft = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(withDraft.filter(isGoalRace).length, 1);
  assert.equal(withDraft[0].created, result[0].created);
  assert.equal(withDraft[1].headline, "Test Editorial Brief");
});
