// MLSPA does not publish MLS player IDs. A unique, same-club full name is
// required; names from the official roster are tied to the cache's Sportec ID.
const { seasonConfig } = require("../season/catalog.js");
const GUIDE_URL = "https://www.mlsplayers.org/salary-guide";
const normal = (input) => String(input ?? "")
  // Older guide exports kept the HTML spelling of apostrophes.
  .replace(/&(?:apos|#0*39|#x0*27);/gi, "'")
  .normalize("NFKD")
  .replace(/\p{M}+/gu, "").toLowerCase()
  .replace(/['’‘]/g, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const CLUBS = {
  ATL:["Atlanta United","Atlanta United FC"], ATX:["Austin FC"],
  CLT:["Charlotte FC"], CHI:["Chicago Fire","Chicago Fire FC"], CIN:["FC Cincinnati"],
  CLB:["Columbus Crew"], COL:["Colorado Rapids"], DAL:["FC Dallas"], DC:["DC United","D.C. United"],
  HOU:["Houston Dynamo","Houston Dynamo FC"], LA:["LA Galaxy"], LAFC:["LAFC","Los Angeles FC"],
  MIA:["Inter Miami","Inter Miami CF"], MIN:["Minnesota United","Minnesota United FC"],
  MTL:["CF Montréal"], NSH:["Nashville SC"], NE:["New England Revolution"],
  NYC:["New York City FC"], RBNY:["New York Red Bulls","Red Bull New York"],
  ORL:["Orlando City","Orlando City SC"], PHI:["Philadelphia Union"], POR:["Portland Timbers"],
  RSL:["Real Salt Lake"], SD:["San Diego FC"], SJ:["San Jose Earthquakes"],
  SEA:["Seattle Sounders FC"], SKC:["Sporting Kansas City"], STL:["St. Louis City SC"],
  TOR:["Toronto FC"], VAN:["Vancouver Whitecaps","Vancouver Whitecaps FC"],
};
const toClub = new Map(Object.entries(CLUBS).flatMap(([key, labels]) => labels.map((label) => [normal(label),key])));
const keyOf = (team, name) => `${team}|${name}`;
const fullName = (p) => `${p.firstName || ""} ${p.lastName || ""}`.trim();

// Exact MLSPA forms reviewed against official club/league player records, never
// generated from tokens or last names. The alias preserves the Sportec identity.
const VERIFIED_GUIDE_NAMES = {
  "MLS-OBJ-000AIQ": ["Mamadou Mbacke"], // St. Louis' Mamadou Mbacke Fall; not teammate Fallou Fall
  "MLS-OBJ-000396": ["Lionel Messi"],
  "MLS-OBJ-000C5Q": ["Heung-min Son"],
  "MLS-OBJ-0000EK": ["Tah Anunga"], // mlssoccer.com/players/tah-brian-anunga/
  "MLS-OBJ-0000L5": ["JT Marcinkowski"], // mlssoccer.com/players/jt-marcinkowski/
  "MLS-OBJ-00077Y": ["Carlos Garcés"], // lagalaxy.com/news/la-galaxy-acquire-defender-emiro-garces-on-loan-from-deportivo-pereira
  "MLS-OBJ-0001J2": ["João Klauss de Mello"], // St. Louis CITY SC official media guide
  "MLS-OBJ-0007VO": ["João Gabriel Martins Peglow"], // theanalyst.com/players/12768/peglow
  "MLS-OBJ-0007XE": ["Rafael Cabral Barbosa"], // Opta full name
  "MLS-OBJ-0005JS": ["Nicolas Hansen"], // Colorado Rapids first-team contract announcement
  "MLS-OBJ-000CI0": ["Guilherme Augusto Vieira dos Santos"], // CBF player record names Houston Dynamo
  "MLS-OBJ-000397": ["Rafael Navarro Leal"], // theanalyst.com/players/13168/rafael-navarro
};
const validMoney = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

function validatedGuideDate(guide, cacheSeason) {
  const scope = seasonConfig(cacheSeason);
  const text = guide?.asOfDate;
  if (guide?.sourceUrl !== GUIDE_URL || !scope || !Array.isArray(guide.players) ||
      typeof text !== "string" || !/^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(text)) return null;
  const date = new Date(text + " UTC");
  const dateFormat = new Intl.DateTimeFormat("en-US",{timeZone:"UTC",month:"long",day:"numeric",year:"numeric"});
  if (!Number.isFinite(date.valueOf()) || dateFormat.format(date) !== text ||
      date.getUTCFullYear() !== scope.providers?.opta?.year ||
      (guide.generated && (!Number.isFinite(Date.parse(guide.generated)) ||
        date.valueOf() > Date.parse(guide.generated)))) return null;
  return date.toISOString().slice(0,10);
}

function clearSalary(p) {
  // The grading adapter's legacy `salary` fallback must not revive an
  // unmatched value. Roster designations (isDP, isU22, etc.) are not salaries.
  delete p.baseSalary;
  delete p.guaranteedComp;
  delete p.salaryAsOf;
  delete p.salarySource;
  delete p.salaryIdentity;
  p.salary = 0;
}

function applySalaryGuide(cache, guide, roster) {
  return matchSalaryGuide(cache, guide, roster);
}

function matchSalaryGuide(cache, guide, roster, acceptedSnapshot = false) {
  const asOf = validatedGuideDate(guide, cache.season);
  // fetch-data copies historical rows from the previous accepted season cache.
  // Snapshot this evidence before clearing fields; never roll it into a new guide.
  const historical = new Map();
  for (const p of cache.players) {
    if (asOf && (acceptedSnapshot || p.departed === true || Number.isInteger(p.missingRuns) && p.missingRuns > 0) &&
        /^MLS-OBJ-[A-Z0-9]+$/.test(p.sportecId || "") && p.salarySource === "MLSPA" &&
        p.salaryAsOf === asOf && validMoney(p.baseSalary) && validMoney(p.guaranteedComp)) {
      historical.set(p, {baseSalary:p.baseSalary, guaranteedComp:p.guaranteedComp, identity:p.salaryIdentity});
    }
    clearSalary(p);
  }
  cache.salaryGuide = asOf ? { asOf, source: "MLSPA Salary Guide", sourceUrl: GUIDE_URL } : null;
  if (!asOf) return { matched:0, ambiguous:0, unknown:cache.players.length, asOf:null };

  const guideByKey = new Map();
  for (const g of guide.players) {
    const team = toClub.get(normal(g.club)), name = normal(fullName(g));
    if (!team || !name) continue; // retired or league-pool records don't join
    const key = keyOf(team,name);
    if (!guideByKey.has(key)) guideByKey.set(key,[]);
    guideByKey.get(key).push(g);
  }

  const rosterById = new Map();
  for (const p of roster?.players || []) {
    if (!p.sportecId) continue;
    rosterById.set(p.sportecId, rosterById.has(p.sportecId) ? null : p);
  }

  const sportecCount = new Map();
  for (const p of cache.players) {
    if (p.sportecId) sportecCount.set(p.sportecId,(sportecCount.get(p.sportecId) || 0)+1);
  }
  const claims = new Map();
  const candidates = new Map();
  for (const p of cache.players) {
    const identity = p.sportecId;
    if (!identity || sportecCount.get(identity) !== 1 ||
        (p.ids?.sportec != null && p.ids.sportec !== identity)) continue;
    const rosterPlayer = rosterById.get(identity);
    // Refuse to infer a club from names, including when roster and cache disagree.
    if (rosterPlayer === null || (rosterPlayer && rosterPlayer.clubAbbr !== p.t)) continue;
    const names = [p.n];
    if (rosterPlayer) {
      names.push(fullName(rosterPlayer), rosterPlayer.displayName, ...(VERIFIED_GUIDE_NAMES[identity] ?? []));
      // A roster URL slug is another official full-name spelling, not a fuzzy match.
      if (typeof rosterPlayer.slug === "string" && /^[\p{L}]+(?:-[\p{L}]+)+$/u.test(rosterPlayer.slug)) {
        names.push(rosterPlayer.slug);
      }
    }
    const direct = names.map(normal).filter(Boolean);
    const evidence = !rosterPlayer && historical.get(p);
    const prior = evidence?.identity;
    // Keep official name evidence after a player leaves the current roster. The
    // curated aliases bootstrap older snapshots without saved match provenance.
    const aliases = evidence && (!prior || prior.sportecId === identity && prior.club === p.t)
      ? [...(VERIFIED_GUIDE_NAMES[identity] ?? []), prior?.guideName].map(normal).filter(Boolean)
      : [];
    const keys = [...new Set([...direct,...aliases].map((name) => keyOf(p.t,name)))];
    const matches = keys.flatMap((key) => guideByKey.get(key) || []);
    candidates.set(p,{matches,direct,evidence});
    for (const record of matches) claims.set(record, (claims.get(record) || 0) + 1);
  }

  let matched = 0, ambiguous = 0;
  for (const [p, {matches,direct,evidence}] of candidates) {
    if (matches.length !== 1 || claims.get(matches[0]) !== 1) {
      if (matches.length) ambiguous++;
      continue;
    }
    const {baseSalary, guaranteedComp} = matches[0];
    const guideName = normal(fullName(matches[0]));
    if (!validMoney(baseSalary) || !validMoney(guaranteedComp) || guaranteedComp < baseSalary) continue;
    // An alias-only historical match must reproduce both prior amounts exactly.
    // Keep all competing claims above, even when one claim will fail this check.
    if (!direct.includes(guideName) &&
        (baseSalary !== evidence?.baseSalary || guaranteedComp !== evidence?.guaranteedComp)) continue;
    p.salaryIdentity = {sportecId:p.sportecId, club:p.t, guideName};
    p.baseSalary = baseSalary;
    p.guaranteedComp = guaranteedComp;
    p.salary = guaranteedComp;
    p.salaryAsOf = asOf;
    p.salarySource = "MLSPA";
    matched++;
  }
  return { matched, ambiguous, unknown:cache.players.length-matched, asOf };
}

// Permit a first-miss historical row without minutes only when the accepted
// snapshot's same-season, dated MLSPA match reproduces exactly. Use only
// already verified name evidence; never infer a new alias from the guide.
function verifiedHistoricalSalaryIds(previous, guide, season) {
  const ids = new Set();
  if (previous?.season !== season || !Array.isArray(previous.players)) return ids;
  const date = validatedGuideDate(guide,season);
  if (!date || previous.salaryGuide?.asOf !== date) return ids;
  const candidate = {season,players:previous.players.map(p=>({...p}))};
  matchSalaryGuide(candidate,guide,null,true);
  for (const [i, p] of previous.players.entries()) {
    const exact = candidate.players[i];
    if (/^MLS-OBJ-[A-Z0-9]+$/.test(p.sportecId || "") && p.salarySource === "MLSPA" &&
        p.salaryAsOf === date && exact.salarySource === "MLSPA" &&
        exact.baseSalary === p.baseSalary && exact.guaranteedComp === p.guaranteedComp)
      ids.add(p.sportecId);
  }
  return ids;
}

module.exports = { applySalaryGuide, validatedGuideDate, verifiedHistoricalSalaryIds };
