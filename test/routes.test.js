const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"); const path = require("path");
const ROOT = path.join(__dirname, "..");
const { load, req } = require("./_engine");
const E = load();

test("slugify: diacritics, spaces, punctuation", () => {
  assert.equal(E.slugify("Lionel Messi"), "lionel-messi");
  assert.equal(E.slugify("Émil Forsberg"), "emil-forsberg");
  assert.equal(E.slugify("Heung-min Son"), "heung-min-son");
  assert.equal(E.slugify("  O'Neill "), "o-neill");
});
test("player slug index suffixes duplicate normalized names and preserves the first same-team row", () => {
  const players = [
    { id: "a", name: "Tést Name", team: "CLB" },
    { id: "b", name: "Test Name", team: "DAL" },
    { id: "c", name: "Test Name", team: "CLB" },
    { id: "d", name: "Different Name", team: "DAL" },
  ];
  const { toSlug, fromSlug } = E.playerSlugIndex(players);
  assert.deepEqual({ ...toSlug }, { a: "test-name-clb", b: "test-name-dal", c: "test-name-clb", d: "different-name" });
  assert.deepEqual({ ...fromSlug }, { "test-name-clb": players[0], "test-name-dal": players[1], "different-name": players[3] });
});
test("each checked-in archive player index matches the sanitized client cache rows", () => {
  const { AVAILABLE_SEASONS, CURRENT_SEASON } = req("src/analytics/archive.mjs");
  for (const season of AVAILABLE_SEASONS.filter(year => year !== CURRENT_SEASON)) {
    const { players } = require("../public/data/mls-cache-" + season + ".json");
    const rows = players.filter(r => r && r.n && r.t && typeof r.n === "string")
      .map(E.validatePlayer).map((p, i) => ({ id: "p" + i, name: p.n, team: p.t }));
    const { fromSlug } = E.playerSlugIndex(rows);
    const expected = Object.fromEntries(Object.entries(fromSlug).map(([slug, row]) => [slug, row.name]));
    assert.deepEqual(require("../public/data/archive-routes-" + season + ".json"), { season, players: expected });
  }
});
test("client route tables: aliases resolve", () => {
  const { ROUTE_PATHS, PATH_TABS } = require("./_engine").req("src/routing/routes.mjs");
  assert.equal(PATH_TABS["/table"], "rankings"); assert.equal(PATH_TABS["/data-status"], "methodology"); assert.equal(PATH_TABS["/valuations"], "valuations");
  for (const [tab, p] of Object.entries(ROUTE_PATHS)) assert.equal(PATH_TABS[p], tab, p);
});

// edge metadata (pure)
test("edge metaFor: sections, aliases, players, teams, matchups, 404s", async () => {
  const mod = await import(require("url").pathToFileURL(path.join(ROOT, "functions/[[path]].js")).href);
  const routes = { season: 2026, players: { "leo-messi": { n: "Leo Messi", t: "MIA", tn: "Inter Miami CF", pos: "Forward", g: 99, gl: 18, as: 10, m: 1740, h: "headshots/leo-messi.png" } },
    teams: { "atlanta-united-fc": { abbr: "ATL", name: "Atlanta United FC", conf: "Eastern", g: 70, pts: 22, rank: 28, logo: null }, "orlando-city-sc": { abbr: "ORL", name: "Orlando City SC", conf: "Eastern", g: 73, pts: 28, rank: 20, logo: "https://x/orl.png" } },
    fixtures: [{ home: "ATL", away: "ORL", date: "2026-09-09T23:30Z" }] };
  assert.equal(mod.metaFor("/", routes).meta, null);
  assert.match(mod.metaFor("/players", null).meta.title, /Player Grades/);
  assert.equal(mod.metaFor("/table", null).meta.url, "https://usfootyindex.com/power-rankings");
  assert.equal(mod.metaFor("/data-status", null).meta.url, "https://usfootyindex.com/methodology");
  const pm = mod.metaFor("/players/leo-messi", routes); assert.equal(pm.status, 200); assert.match(pm.meta.title, /Leo Messi/); assert.equal(pm.meta.jsonld["@type"], "Person"); assert.match(pm.meta.image, /headshots\/leo-messi\.png$/);
  assert.equal(mod.metaFor("/players/nobody", routes).status, 404);
  const tm = mod.metaFor("/teams/orlando-city-sc", routes); assert.equal(tm.meta.jsonld["@type"], "SportsTeam"); assert.equal(tm.meta.image, "https://x/orl.png");
  const mu = mod.metaFor("/matchup/orl-v-atl", routes); assert.equal(mu.meta.url, "https://usfootyindex.com/matchup/atl-v-orl", "venue from fixture wins"); assert.equal(mu.meta.jsonld.startDate, "2026-09-09T23:30Z");
  assert.equal(mod.metaFor("/matchup/zzz-v-atl", routes).status, 404);
  assert.equal(mod.metaFor("/matchups", null).status, 200);
  assert.equal(mod.metaFor("/not-a-page", null).status, 404);
});

test("sitemap: absolute https URLs, includes sections and no duplicates", () => {
  const xml = fs.readFileSync(path.join(ROOT, "public/sitemap.xml"), "utf8");
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.ok(locs.length > 100);
  assert.ok(locs.every(u => u.startsWith("https://usfootyindex.com/")));
  assert.ok(locs.every(u => !u.includes("?season=")), "archives aren't indexed");
  assert.equal(new Set(locs).size, locs.length, "no duplicate URLs");
  for (const p of ["/", "/players", "/teams", "/power-rankings", "/methodology", "/matchups"]) assert.ok(locs.includes("https://usfootyindex.com" + p), p);
});

test("archive detail previews use the requested season without current-season stats", async () => {
  const { metaFor } = await import(require("url").pathToFileURL(path.join(ROOT, "functions/[[path]].js")).href);
  const routes = { season: 2026,
    players: { "leo-messi": { n: "Leo Messi", tn: "Inter Miami CF", t: "MIA", pos: "Forward", g: 99, gl: 18, as: 10, m: 1740, h: "headshots/messi.png" } },
    teams: { "columbus-crew": { name: "Columbus Crew", conf: "Eastern", g: 72, pts: 47, rank: 3 } } };
  const player = "/players/leo-messi";
  const team = "/teams/columbus-crew";
  const current = metaFor(player, routes);
  assert.match(current.meta.desc, /grade 99.*18 G, 10 A, 1740 min.*2026/);
  for (const query of ["?season=2026", "?season=2031", "?season=abc", "?season=", "?season=%ZZ"]) {
    assert.deepEqual(metaFor(player, routes, query), current);
  }
  for (const [path, name] of [[player, "Leo Messi"], [team, "Columbus Crew"]]) {
    for (const year of [2024, 2025]) {
      const archive = { season: year, players: { "leo-messi": "Leo Messi" } };
      const { meta, status } = metaFor(path, routes, "?season=" + year, archive);
      assert.equal(status, 200);
      assert.equal(meta.title, name + " — " + year + " MLS archive | USA Footy Index");
      assert.equal(meta.desc, "Browse the " + year + " MLS archive on USA Footy Index.");
      assert.equal(meta.url, "https://usfootyindex.com" + path + "?season=" + year);
      assert.equal(meta.image, "https://usfootyindex.com/og-image.png");
      assert.equal(meta.noindex, true);
      assert.equal(meta.jsonld, undefined);
    }
  }
  assert.equal(metaFor("/players/nobody", routes, "?season=2024").status, 404);
  assert.equal(metaFor(player, routes, "?season=2024", { season: 2025, players: { "leo-messi": "Leo Messi" } }).status, 404);
  assert.equal(metaFor("/teams/nobody", routes, "?season=2025").status, 404);
});

test("edge handler uses the deployed archive lookup and preserves crawler-facing tags", async () => {
  const { onRequest } = await import(require("url").pathToFileURL(path.join(ROOT, "functions/[[path]].js")).href);
  const tags = new Map();
  const old = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = class {
    on(selector, handlers) {
      handlers.element({ setAttribute: (_, value) => tags.set(selector, value),
        setInnerContent: value => tags.set(selector, value), append: value => tags.set(selector, value),
        remove: () => tags.delete(selector) });
      return this;
    }
    transform(response) { return response; }
  };
  try {
    const fetched = [];
    const env = { ASSETS: { fetch: async input => {
      const p = new URL(input instanceof Request ? input.url : input).pathname;
      fetched.push(p);
      return new Response(fs.readFileSync(path.join(ROOT, "public", p === "/" ? "index.html" : p)));
    } } };
    const site = "https://usfootyindex.com";
    const visit = async href => {
      tags.clear();
      fetched.length = 0;
      return onRequest({ request: new Request(site + href), env });
    };
    for (const [slug, season, name] of [["cucho-hernandez", 2024, "Cucho Hernández"], ["maarten-paes", 2025, "Maarten Paes"], ["kevin-cabral", 2024, "Kévin Cabral"]]) {
      const canonical = site + "/players/" + slug + "?season=" + season;
      assert.equal((await visit("/players/" + slug + "?utm_source=test&season=" + season)).status, 200);
      assert.deepEqual(fetched, ["/", "/data/archive-routes-" + season + ".json"]);
      assert.equal(tags.get("title"), name + " — " + season + " MLS archive | USA Footy Index");
      for (const key of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) assert.equal(tags.get(key), tags.get("title"));
      for (const key of ['meta[property="og:description"]', 'meta[name="twitter:description"]']) assert.equal(tags.get(key), tags.get('meta[name="description"]'));
      assert.equal(tags.get('link[rel="canonical"]'), canonical);
      assert.equal(tags.get('meta[property="og:url"]'), canonical);
      assert.match(tags.get('meta[name="robots"]'), /noindex/);
      assert.equal(tags.has("head"), false);
    }
    for (const href of ["/players/cucho-hernandez?season=2025", "/players/cucho-hernandez", "/players/not-a-player?season=2024", "/players/leo-messi?season=2025", "/players/%ZZ?season=2024"]) {
      assert.equal((await visit(href)).status, 404, href);
      assert.match(tags.get('meta[name="robots"]'), /noindex/, href);
    }
    assert.equal((await visit("/players/leo-messi")).status, 200);
    assert.deepEqual(fetched, ["/", "/data/routes.json"]);
    assert.match(tags.get("title"), /Leo Messi.*Grade/);
    assert.match(tags.get('meta[name="description"]'), /2026 MLS season/);
    assert.equal(tags.get('meta[name="robots"]'), "index, follow");
    assert.match(tags.get("head"), /application\/ld\+json/);
  } finally { globalThis.HTMLRewriter = old; }
});
