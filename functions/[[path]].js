// functions/[[path]].js — serves the SPA shell for every page URL and rewrites the <head>
// per route (title, description, canonical, Open Graph, Twitter, JSON-LD) so link previews
// and crawlers see real player/team metadata. Static assets never reach this function
// (see public/_routes.json). /api/* is handled by the more specific functions/api/*.js.
import { classifySeasonParam, CURRENT_SEASON, seasonLabel, seasonRouteFile, withSeason } from "../src/analytics/archive.mjs";

import { hasExtraDetailSegments } from "../src/routing/routes.mjs";
import { playerClubLabel } from "../src/routing/detail-metadata.mjs";
import { findUpcomingFixture } from "../src/data/scheduled-fixtures.mjs";

const SITE = "https://usfootyindex.com";
const SITE_NAME = "USA Footy Index";
const DEFAULT_IMG = SITE + "/og-image.png";
const SECTIONS = {
  "/": null,
  "/players": ["Player Grades \u2014 MLS", "PFF-style composite grades for every MLS player, ranked. Position-weighted, minutes-adjusted, updated after every matchweek."],
  "/teams": ["Team Grades \u2014 MLS", "Minutes-weighted composite grades for all 30 MLS clubs, with full roster breakdowns."],
  "/power-rankings": ["MLS Power Rankings & Table", "Composite power rankings (points, team grade, recent form) alongside the official MLS standings."],
  "/table": "/power-rankings", "/standings": "/power-rankings",
  "/leaders": ["MLS Stat Leaders, Team of the Week & Best XI", "Golden Boot race, assists, Goals Added, xG, save quality, and the highest-graded XI of the week."],
  "/values": ["MLS Market Values & Value Efficiency", "Market values for MLS players and who delivers the most grade per dollar."],
  "/valuations": "/values",
  "/positions": ["MLS Positional Rankings", "The best MLS players at every position, graded and ranked."],
  "/compare": ["Compare MLS Players", "Head-to-head radar comparison of up to three MLS players across attack, passing, defense, creativity and carrying."],
  "/trade-machine": ["MLS Trade Machine", "Build a trade between MLS clubs and see how the Index grades it."],
  "/trade": "/trade-machine",
  "/ask": ["Ask USFI \u2014 MLS questions, answered from the Index", "Ask questions about MLS players, grades, races and the table, answered strictly from the Index record."],
  "/season-ratings": ["MLS Season Ratings", "Full-season composite ratings with form curves and consistency for every MLS player."],
  "/season": "/season-ratings",
  "/defense": ["MLS Defensive Grades", "Defensive grades, tackles, aerials, pressures and clearances for every MLS player."],
  "/passing": ["MLS Passing Grades", "Passing grades, completion vs expected, progressive and final-third passing for every MLS player."],
  "/playoffs": ["MLS Cup Playoffs", "MLS postseason results by round, best-of-three series and playoff format previews for the 2027 Sprint and 2027–28 seasons."],
  "/matchups": ["MLS Matchups \u2014 Every Fixture, Previewed", "Every upcoming MLS fixture with team grade, points, last-five form, key player battles and a clearly labelled Index lean."],
  "/opponent-scout": ["Opponent Scout", "Scout verified MLS matchups, explore regular-season form and share your own fixture pick."],
  "/build-your-xi": ["Build Your XI", "Pick a formation, choose eleven MLS players from the selected season, and share your lineup."],
  "/club-debate": ["Club Debate of the Week", "Compare two MLS club players using the same season numbers, make your pick, and share your case."],
  "/methodology": ["Methodology & Data Status \u2014 How the Index Works", "How USA Footy Index grades MLS players: per-90 rates, shrinkage, percentile ranks, position weights, the 42\u201399 scale, team grade vs table vs power rank, sources, update schedule and limitations."],
  "/data-status": "/methodology", "/about-the-index": "/methodology",
};
// Route rows are keyed by the canonical slug. Accept the same club shortcuts
// as the app; never guess a player's identity from a partial or similar name.
function clubSlug(teams, value) {
  if (!teams || !value) return null;
  const slug = value.toLowerCase();
  if (Object.hasOwn(teams, slug)) return slug;
  return Object.keys(teams).find(key => teams[key].abbr?.toLowerCase() === slug) ?? null;
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Archive pages use only names, never current-season facts.
function archiveMeta(kind, slug, season, name, opts) {
  const subject = name || (kind === "players" ? "MLS player" : "MLS team");
  return {
    title: subject + " — " + seasonLabel(season) + " MLS archive | " + SITE_NAME,
    desc: "Browse the " + seasonLabel(season) + " MLS archive on USA Footy Index.",
    url: SITE + withSeason("/" + kind + "/" + slug, season, opts),
    image: DEFAULT_IMG, card: "summary_large_image", noindex: true,
  };
}

function seasonForSearch(search, opts) {
  // Match the client parser, including invalid and duplicate season parameters.
  try { return classifySeasonParam(search, opts).season; } catch { return CURRENT_SEASON; }
}

// Pure: given the current route data and optional archive player index, return metadata + status.
export function metaFor(path, routes, search = "", archive = null, opts) {
  path = (path || "/").replace(/\/+$/, "") || "/";
  let meta = null, status = 200, redirect;
  let sec = SECTIONS[path], canonPath = path;
  if (typeof sec === "string") { canonPath = sec; sec = SECTIONS[sec]; }
  const seg = path.split("/").filter(Boolean);
  const season = seasonForSearch(search, opts);
  const compoundArchive = season !== CURRENT_SEASON && typeof season === "string";

  if (hasExtraDetailSegments(path)) {
    status = 404;
    meta = { title: "Not found | " + SITE_NAME, desc: "That page does not exist in the Index.", url: SITE + withSeason(path, season, opts), image: DEFAULT_IMG, card: "summary_large_image", noindex: true };
  } else if ((seg[0] === "players" || seg[0] === "teams") && seg[1]) {
    let slug;
    try { slug = decodeURIComponent(seg[1]); } catch {}
    const records = routes?.[seg[0]];
    if (seg[0] === "teams") slug = clubSlug(records, slug);
    const record = slug && records && Object.hasOwn(records, slug) ? records[slug] : null;
    if (season !== CURRENT_SEASON) {
      // The client resolves archive players from the chosen season but teams from the stable
      // league directory. Do not fall through to current metadata for a missing archive player.
      const names = archive?.season === season ? archive.players : null;
      const name = seg[0] === "players" ? (slug && names && Object.hasOwn(names, slug) ? names[slug] : null) : record?.name;
      if (name) {
        meta = archiveMeta(seg[0], slug, season, name, opts);
      } else {
        status = 404;
        meta = { title: "Not found | " + SITE_NAME, desc: "That page does not exist in the Index.", url: SITE + withSeason(path, season, opts), image: DEFAULT_IMG, card: "summary_large_image", noindex: true };
      }
    } else if (!record && seg[0] === "players" && slug === "lionel-messi" && records && Object.hasOwn(records, "leo-messi")) {
      // The current feed says Leo Messi. The archive's own slug may already be Lionel Messi.
      redirect = "/players/leo-messi";
    } else if (record && seg[0] === "players") {
      const p = record;
      const grade = p.g != null ? " · Grade " + p.g : "";
      // Unversioned or less-than-confirmed data can describe a historical record,
      // but only the new explicit current status justifies a schema affiliation.
      const club = playerClubLabel(p.tn || p.t, p.clubStatus ?? "unconfirmed");
      const role = [p.pos, club].filter(Boolean).join(", ");
      const stats = [p.gl != null ? p.gl + " G" : null, p.as != null ? p.as + " primary A" : null, p.m != null ? p.m + " min" : null].filter(Boolean).join(", ");
      meta = {
        title: p.n + (role ? " — " + role : "") + grade + " | " + SITE_NAME,
        desc: p.n + (role ? " (" + role + ")" : "") + ": USA Footy Index grade " + (p.g != null ? p.g : "not yet rated") + (stats ? " · " + stats : "") + " in the " + seasonLabel(routes.season) + " MLS season. Grades, per-90 production, match log and comparisons.",
        url: SITE + "/players/" + slug,
        image: p.h ? SITE + "/" + p.h.replace(/^\.?\//, "") : DEFAULT_IMG,
        card: p.h ? "summary" : "summary_large_image",
        jsonld: { "@context": "https://schema.org", "@type": "Person", name: p.n, url: SITE + "/players/" + slug,
          jobTitle: p.pos ? "Soccer player (" + p.pos + ")" : "Soccer player",
          ...(club && p.clubStatus === "current" ? { affiliation: { "@type": "SportsTeam", name: club, sport: "Soccer" } } : {}),
          ...(p.h ? { image: SITE + "/" + p.h.replace(/^\.?\//, "") } : {}) },
      };
    } else if (record && seg[0] === "teams") {
      const t = record;
      meta = {
        title: t.name + " \u2014 Team Grade" + (t.g != null ? " " + t.g : "") + " & Roster | " + SITE_NAME,
        desc: t.name + " (" + t.conf + " Conference): USA Footy Index team grade " + (t.g != null ? t.g : "\u2014") + (t.pts != null ? ", " + t.pts + " points" : "") + (t.rank != null ? ", #" + t.rank + " in the composite rankings" : "") + ". Graded roster, best players and squad value.",
        url: SITE + "/teams/" + slug,
        image: t.logo || DEFAULT_IMG,
        card: t.logo ? "summary" : "summary_large_image",
        jsonld: { "@context": "https://schema.org", "@type": "SportsTeam", name: t.name, sport: "Soccer", url: SITE + "/teams/" + slug, memberOf: { "@type": "SportsOrganization", name: "Major League Soccer" }, ...(t.logo ? { logo: t.logo } : {}) },
      };
    } else {
      status = 404;
      meta = { title: "Not found | " + SITE_NAME, desc: "That page does not exist in the Index.", url: SITE + path, image: DEFAULT_IMG, card: "summary_large_image", noindex: true };
    }
  } else if (seg[0] === "matchup" && seg[1]) {
    let parts = [];
    try { parts = decodeURIComponent(seg[1]).toLowerCase().split("-v-"); } catch {}
    const teams = routes?.teams;
    const H = teams?.[clubSlug(teams, parts[0])], A = teams?.[clubSlug(teams, parts[1])];
    if (seg.length === 2 && parts.length === 2 && H && A && H.abbr !== A.abbr) {
      const pairing = (a,b) => a.abbr.toLowerCase() + "-v-" + b.abbr.toLowerCase();
      const nameFor = (a,b) => a.name + " v " + b.name;
      if (season !== CURRENT_SEASON) {
        // A selectable pairing is not proof the clubs met in that season.
        meta = archiveMeta("matchup", pairing(H,A), season, nameFor(H,A) + " — Head-to-Head", opts);
      } else {
        const fx = findUpcomingFixture(routes.fixtures, H.abbr, A.abbr, opts?.now ?? Date.now());
        const first = fx?.home === A.abbr ? A : H, second = first === H ? A : H;
        const name = nameFor(first,second);
        const url = SITE + "/matchup/" + pairing(first,second);
        meta = {
          title: name + (fx ? " — Match Preview" : " — Head-to-Head") + " | " + SITE_NAME,
          desc: fx
            ? first.name + " hosts " + second.name + ". Compare the clubs' regular-season team grades, points per game and verified recent form from the Index."
            : "Compare " + first.name + " and " + second.name + ": regular-season team grades, points per game, and past meetings where verified. No upcoming fixture is confirmed in the Index.",
          url,
          image: DEFAULT_IMG, card: "summary_large_image",
          ...(fx ? { jsonld: { "@context": "https://schema.org", "@type": "SportsEvent", name, sport: "Soccer",
            startDate: fx.date, homeTeam: { "@type": "SportsTeam", name: first.name }, awayTeam: { "@type": "SportsTeam", name: second.name },
            organizer: { "@type": "SportsOrganization", name: "Major League Soccer" }, url } } : {}),
        };
      }
    } else {
      status = 404;
      meta = { title: "Not found | " + SITE_NAME, desc: "That matchup is not in the Index.", url: SITE + path, image: DEFAULT_IMG, card: "summary_large_image", noindex: true };
    }
  } else if (canonPath === "/playoffs" && season !== CURRENT_SEASON) {
    const label = seasonLabel(season);
    meta = { title: label + " MLS Cup Playoffs | " + SITE_NAME,
      desc: "The Index doesn’t have verified playoff results for " + label + ".",
      url: SITE + withSeason(canonPath, season, opts), image: DEFAULT_IMG, card: "summary_large_image", noindex: true };
  } else if (compoundArchive && (Array.isArray(sec) || path === "/")) {
    meta = {
      title: (sec?.[0] || SITE_NAME) + " — " + seasonLabel(season) + " archive",
      desc: "Browse the " + seasonLabel(season) + " MLS archive on USA Footy Index.",
      url: SITE + withSeason(canonPath, season, opts), image: DEFAULT_IMG, card: "summary_large_image", noindex: true,
    };
  } else if (Array.isArray(sec)) {
    meta = { title: sec[0] + " | " + SITE_NAME, desc: sec[1], url: SITE + canonPath, image: DEFAULT_IMG, card: "summary_large_image" };
  } else if (path !== "/") {
    status = 404;
    meta = { title: "Not found | " + SITE_NAME, desc: "That page does not exist in the Index.", url: SITE + path, image: DEFAULT_IMG, card: "summary_large_image", noindex: true };
  }

  return redirect ? { meta, status: 302, redirect } : { meta, status };
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  // Keep future assets out of the shell, but never treat a malformed deep link as a file.
  const extraDetail = hasExtraDetailSegments(path);
  if (!extraDetail && /\.(?:[a-z0-9]{2,5}|webmanifest)$/i.test(path)) return env.ASSETS.fetch(request);
  const shellReq = new Request(new URL("/", url.origin), { headers: request.headers, method: "GET" });
  const shell = await env.ASSETS.fetch(shellReq);
  if (!shell.ok) return shell;

  const seg = path.split("/").filter(Boolean);
  let routes = null, archive = null;
  if (!extraDetail && (seg[0] === "players" || seg[0] === "teams" || seg[0] === "matchup") && seg[1]) {
    const season = seasonForSearch(url.search);
    const archivePlayer = seg[0] === "players" && season !== CURRENT_SEASON;
    const dataSeason = archivePlayer ? season : CURRENT_SEASON;
    const dataPath = "/data/" + seasonRouteFile(dataSeason);
    try {
      const r = await env.ASSETS.fetch(new URL(dataPath, url.origin));
      if (r.ok) {
        const data = await r.json();
        if (data?.season === dataSeason) {
          if (archivePlayer) archive = data;
          else routes = data;
        }
      }
    } catch {}
  }
  const { meta, status, redirect } = metaFor(path, routes, url.search, archive);
  if (redirect) return new Response(null, { status, headers: { Location: redirect + url.search, "Cache-Control": "no-store" } });

  const headers = new Headers(shell.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "public, max-age=300, s-maxage=600");
  if (!meta) return new Response(shell.body, { status: 200, headers });

  const set = (attr, val) => ({ element(e) { e.setAttribute(attr, val); } });
  const rw = new HTMLRewriter()
    .on("title", { element(e) { e.setInnerContent(meta.title); } })
    .on('meta[name="description"]', set("content", meta.desc))
    .on('link[rel="canonical"]', set("href", meta.url))
    .on('meta[property="og:title"]', set("content", meta.title))
    .on('meta[property="og:description"]', set("content", meta.desc))
    .on('meta[property="og:url"]', set("content", meta.url))
    .on('meta[property="og:image"]', set("content", meta.image))
    .on('meta[property="og:type"]', set("content", meta.jsonld && meta.jsonld["@type"] === "Person" ? "profile" : "website"))
    .on('meta[name="twitter:card"]', set("content", meta.card))
    .on('meta[name="twitter:title"]', set("content", meta.title))
    .on('meta[name="twitter:description"]', set("content", meta.desc))
    .on('meta[name="twitter:image"]', set("content", meta.image))
    .on('meta[name="robots"]', set("content", meta.noindex ? "noindex, nofollow" : "index, follow"))
    .on("head", { element(e) {
      if (meta.jsonld) e.append('<script type="application/ld+json">' + JSON.stringify(meta.jsonld).replace(/</g, "\\u003c") + "</script>", { html: true });
    } });
  if (meta.image !== DEFAULT_IMG) {
    rw.on('meta[property="og:image:width"]', { element(e) { e.remove(); } }).on('meta[property="og:image:height"]', { element(e) { e.remove(); } });
  }
  return rw.transform(new Response(shell.body, { status, headers }));
}
