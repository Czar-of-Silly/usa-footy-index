const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { seasonLocalDay } = require("../src/data/feed-season");
const { games } = require("../public/data/playoffs-2026.json");
const articles = require("../public/data/articles.json");

test("the recap generator uses the Eastern date for all three December 2 playoff kickoffs", () => {
  const generator = readFileSync(join(__dirname,"../generate-articles.js"),"utf8");
  assert.match(generator, /facts\.recaps\.push\(\{[^\n]+date: seasonLocalDay\(m\.date\)/);
  const gamesById = new Map(games.map(g => [g.id,g]));
  for (const id of ["401933719","401933735","401933715"]) {
    const game = gamesById.get(id);
    assert.equal(game.date.slice(0,10), "2026-12-03");
    assert.equal(seasonLocalDay(game.date), "2026-12-02");
  }
  assert.equal(seasonLocalDay("2026-12-03T05:00:00Z"), "2026-12-03");
});

test("the three affected saved recaps all label the verified date as December 2", () => {
  const headlines = [
    "San Jose runs riot; St. Louis edges LAFC 1-0",
    "San Jose puts three past Houston; St. Louis edges LAFC",
    "San Jose, St. Louis, New England all win at home",
  ];
  for (const headline of headlines) {
    const article = articles.find(a => a.headline === headline);
    assert.ok(article, headline);
    const copy = [article.kicker,article.dek,article.body].join(" ");
    assert.match(copy, /Dec(?:ember|\.) 2\b/);
    assert.doesNotMatch(copy, /Dec(?:ember|\.) 3\b/);
  }
});
