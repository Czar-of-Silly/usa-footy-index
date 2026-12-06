const { test } = require("node:test");
const assert = require("node:assert/strict");
const { seasonLocalDay } = require("../src/data/feed-season");
const { verifiedEdition } = require("../src/editorial/front-page-briefs.js");
const playoffs = require("../public/data/playoffs-2026.json");
const cache = require("../public/data/mls-cache-2026.json");

test("the expected December 2 ET slice is rendered from verified playoff results", () => {
  const ids=["401933719","401933735","401933715"];
  const games=playoffs.games.filter(g=>ids.includes(g.id));
  for (const g of games) {
    assert.equal(g.date.slice(0,10),"2026-12-03");
    assert.equal(seasonLocalDay(g.date),"2026-12-02");
  }
  assert.equal(seasonLocalDay("2026-12-03T05:00:00Z"),"2026-12-03");
  const result=verifiedEdition(cache,playoffs,[],Date.parse("2026-12-03T12:00:00Z")).find(a=>a.key==="results");
  assert.equal(result.headline,"Playoff results · Dec 2");
  assert.match(result.body,/New England Revolution 2–1 Philadelphia Union/);
  assert.match(result.body,/San Jose Earthquakes 3–1 Houston Dynamo FC/);
});
