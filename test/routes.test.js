const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"); const path = require("path");
const ROOT = path.join(__dirname, "..");
const { load, extract } = require("./_engine");
const E = load();

test("slugify: diacritics, spaces, punctuation", () => {
  assert.equal(E.slugify("Lionel Messi"), "lionel-messi");
  assert.equal(E.slugify("Émil Forsberg"), "emil-forsberg");
  assert.equal(E.slugify("Heung-min Son"), "heung-min-son");
  assert.equal(E.slugify("  O'Neill "), "o-neill");
});
test("slugify parity between client and build-routes.js", () => {
  const br = fs.readFileSync(path.join(ROOT, "build-routes.js"), "utf8");
  const m = br.match(/const slugify = \(s\) => ([^\n]+);/);
  assert.ok(m, "build-routes slugify found");
  const server = eval("(s) => " + m[1]);
  for (const n of ["Léo Afonso", "Kévin Denkey", "Dániel Gazdag", "Przemysław Płacheta", "Junior Alonso"]) assert.equal(server(n), E.slugify(n), n);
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
      const { meta, status } = metaFor(path, routes, "?season=" + year);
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
  assert.equal(metaFor("/teams/nobody", routes, "?season=2025").status, 404);
});

test("edge request passes the query to every crawler-facing tag", async () => {
  const { onRequest } = await import(require("url").pathToFileURL(path.join(ROOT, "functions/[[path]].js")).href);
  const tags = new Map();
  const old = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = class {
    on(selector, handlers) {
      handlers.element({ setAttribute: (_, value) => tags.set(selector, value),
        setInnerContent: value => tags.set(selector, value), append: value => tags.set(selector, value) });
      return this;
    }
    transform(response) { return response; }
  };
  try {
    const request = new Request("https://usfootyindex.com/players/leo-messi?season=2024");
    const env = { ASSETS: { fetch: async input => (input instanceof Request ? new URL(input.url) : input).pathname === "/"
      ? new Response("<html></html>") : Response.json({ season: 2026, players: { "leo-messi": { n: "Leo Messi", g: 99 } } }) } };
    assert.equal((await onRequest({ request, env })).status, 200);
    assert.equal(tags.get("title"), "Leo Messi — 2024 MLS archive | USA Footy Index");
    for (const key of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) assert.equal(tags.get(key), tags.get("title"));
    for (const key of ['meta[property="og:description"]', 'meta[name="twitter:description"]']) assert.equal(tags.get(key), tags.get('meta[name="description"]'));
    assert.equal(tags.get('link[rel="canonical"]'), request.url);
    assert.equal(tags.get('meta[property="og:url"]'), request.url);
    assert.match(tags.get('meta[name="robots"]'), /noindex/);
    assert.equal(tags.has("head"), false);
  } finally { globalThis.HTMLRewriter = old; }
});
