// routing/routes.mjs — extracted verbatim from the former inline app (Phase 5.3). Do not edit behaviour here without tests.
// ─── ROUTES (Phase 3) ─────────────────────────────────────────────────
export function slugify(s){return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");}

// For a given season each duplicate name gets a team suffix; the first row wins any
// remaining collision. Shared by both client entry paths and the generated edge route indexes.
export function playerSlugIndex(players, name = p => p.name, team = p => p.team, id = p => p.id) {
  const counts = Object.create(null), toSlug = Object.create(null), fromSlug = Object.create(null);
  const bases = players.map(p => {
    const base = slugify(name(p));
    counts[base] = (counts[base] || 0) + 1;
    return base;
  });
  players.forEach((p, i) => {
    const base = bases[i], slug = counts[base] > 1 ? base + "-" + slugify(team(p)) : base;
    toSlug[id(p, i)] = slug;
    if (!(slug in fromSlug)) fromSlug[slug] = p;
  });
  return { toSlug, fromSlug };
}

// A detail route accepts exactly one non-empty slug. Extra segments describe a
// different, nonexistent page; the client and both servers must not discard them.
export function hasExtraDetailSegments(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  return parts.length > 2 && (parts[0] === "players" || parts[0] === "teams");
}

export const ROUTE_PATHS={front:"/",ask:"/ask",players:"/players",season:"/season-ratings",defense:"/defense",passing:"/passing",teams:"/teams",rankings:"/power-rankings",leaders:"/leaders",valuations:"/values",positions:"/positions",compare:"/compare",trade:"/trade-machine",matchup:"/matchup",matchups:"/matchups",scout:"/opponent-scout",xi:"/build-your-xi",debate:"/club-debate",playoffs:"/playoffs",methodology:"/methodology"};

export const PATH_TABS=Object.fromEntries(Object.entries(ROUTE_PATHS).map(([k,v])=>[v,k]));

PATH_TABS["/table"]="rankings";

PATH_TABS["/standings"]="rankings";

PATH_TABS["/valuations"]="valuations";

PATH_TABS["/trade"]="trade";

PATH_TABS["/season"]="season";

PATH_TABS["/data-status"]="methodology";

PATH_TABS["/about-the-index"]="methodology";

export function sectionForPath(path) {
  return Object.hasOwn(PATH_TABS,path)?PATH_TABS[path]:"not-found";
}

export function decodeRouteSegment(value) {
  try { return typeof value==="string"?decodeURIComponent(value):null; }
  catch { return null; }
}

export const SITE_TITLE="USA Footy Index \u2014 MLS Player Analytics & Grades for Every Player";

