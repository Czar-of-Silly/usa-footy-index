const test = require("node:test");
const assert = require("node:assert/strict");
const { editorialLeadPlayer } = require("../src/data/home-lead-portrait.mjs");

const messi = { name: "Leo Messi", recordedGoals: 26, assists: 5, localHeadshot: "./headshots/leo-messi.png" };
const musa = { name: "Petar Musa", recordedGoals: 22, assists: 8, headshot: "https://example.test/musa.jpg" };
const approved = { status: "approved", editorialSource: "verified-data", season: 2026 };
const goals = { ...approved, key: "golden-boot", headline: "Leo Messi leads with 26 goals", dek: "4 clear of Petar Musa." };

test("matches the sole story subject rather than another player mentioned", () => {
  assert.equal(editorialLeadPlayer(goals, [musa, messi], 2026), messi);
  const assists = { ...approved, key: "assists", headline: "Petar Musa leads with 8 primary assists" };
  assert.equal(editorialLeadPlayer(assists, [messi, musa], 2026), musa);
});

test("never picks one player from tied, team, or recap stories", () => {
  const tied = { ...musa, recordedGoals: 26, assists: 5 };
  assert.equal(editorialLeadPlayer(goals, [tied, messi], 2026), null);
  for (const [key, headline] of [
    ["results", "Playoff results · Dec 5"],
    ["assists", "3-way tie at 13 primary assists"],
    ["golden-boot", "Scoring lead tied at 26 goals"],
    ["toString", goals.headline],
  ]) assert.equal(editorialLeadPlayer({ ...goals, key, headline }, [messi], 2026), null);
});

test("rejects outdated numbers, identity collisions, unverified data and missing headshots", () => {
  for (const [article, players, season] of [
    [goals, [messi], 2025],
    [{ ...goals, status: "draft" }, [messi], 2026],
    [{ ...goals, editorialSource: "unverified" }, [messi], 2026],
    [{ ...goals, headline: "Leo Messi leads with 25 goals" }, [messi], 2026],
    [goals, [messi, { ...messi, recordedGoals: 1 }], 2026],
    [goals, [{ ...messi, localHeadshot: null }], 2026],
    [goals, [{ ...messi, recordedGoals: null, goals: 26 }], 2026],
  ]) assert.equal(editorialLeadPlayer(article, players, season), null);
});
