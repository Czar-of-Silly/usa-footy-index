// Match box scores via ESPN athlete IDs, not by name. Full spelling variants
// require both the date of birth and club; substantively different names are
// confined to these reviewed links from the 2026 MLS and ESPN team rosters.
const aliases = new Map(Object.entries({
  "MLS-OBJ-0005HF": ["138636", "Matt Edwards"],
  "MLS-OBJ-000901": ["335605", "D'Avilla Dje Tah"],
  "MLS-OBJ-0000MN": ["277851", "Joshua Atencio"],
  "MLS-OBJ-000CHF": ["346869", "Sékou Tidiany Bangoura"],
  "MLS-OBJ-00077Y": ["133963", "Carlos Garcés"],
  "MLS-OBJ-0000L5": ["242928", "JT Marcinkowski"],
  "MLS-OBJ-000396": ["45843", "Lionel Messi"],
  "MLS-OBJ-0003DV": ["358595", "Tomás Avilés", "MTL"],
  "MLS-OBJ-0005EB": ["279758", "Matthew Longstaff"],
  "MLS-OBJ-00082B": ["313976", "Ahmed Qasim"],
  "MLS-OBJ-00005T": ["334227", "William Sands"],
  "MLS-OBJ-000BW1": ["108107", "Nicolás Fernández"],
  "MLS-OBJ-000BFS": ["340588", "Iago Teodoro"],
  "MLS-OBJ-000CI1": ["288688", "Japhet Sery"],
  "MLS-OBJ-0007XE": ["134307", "Rafael"],
  "MLS-OBJ-00009K": ["256489", "Samuel Junqua"],
  "MLS-OBJ-000071": ["220478", "Christopher Durkin"],
  "MLS-OBJ-0000LW": ["302893", "Benjamin Kikanovic"],
  "MLS-OBJ-0000M2": ["268173", "Andy Thomas"],
  "MLS-OBJ-0000L1": ["256450", "Daniel Musovski"],
  "MLS-OBJ-0000M6": ["252474", "Nouhou Tolo"],
  "MLS-OBJ-000CI0": ["233578", "Guilherme Augusto"],
  "MLS-OBJ-000DAY": ["297034", "Capita"],
  "MLS-OBJ-0000NB": ["286760", "Jacob Davis"],
  "MLS-OBJ-000CS0": ["276451", "Cheick Sabaly"],
  "MLS-OBJ-00005C": ["297118", "Ralph Priso-Mbongue"],
  "MLS-OBJ-00081M": ["303619", "Alejandro Alvarado Jr."],
}));
// Several ESPN roster bios record a different birth date. These exact records
// agree with MLS on full name, club and shirt number. Pin both provider dates
// and the shirt number; the exception is not transferable to a namesake.
const dateDiscrepancies = new Map(Object.entries({
  "MLS-OBJ-0000HO": ["236641", "Kyle Smith", "1992-01-09", "2004-06-07", "24"],
  "MLS-OBJ-000CH7": ["285473", "Facundo Mura", "1999-03-23", "1999-03-24", "4"],
  "MLS-OBJ-0007XQ": ["315617", "Gonzalo Luján", "2001-04-07", "2001-04-27", "2"],
  "MLS-OBJ-0007V8": ["164551", "Mamadou Fofana", "1998-01-21", "2000-09-17", "2"],
  "MLS-OBJ-0007SY": ["276684", "Alhassan Yusuf", "2000-07-20", "2000-07-18", "80"],
  "MLS-OBJ-00081F": ["389905", "Wyatt Meyer", "2001-11-12", "2001-01-11", "28"],
  "MLS-OBJ-0001JP": ["303894", "Jayden Reid", "2001-08-29", "2008-02-19", "99"],
  "MLS-OBJ-0007NJ": ["307520", "Moisés Mosquera", "2001-04-24", "2001-05-24", "3"],
  "MLS-OBJ-000CL4": ["385082", "Donavan Phillip", "2005-01-04", "2005-04-01", "32"],
  "MLS-OBJ-00081J": ["179245", "Alex Harris", "2005-02-16", "1994-08-31", "16"],
  "MLS-OBJ-000B7U": ["297128", "Gonzalo Tapia", "2002-02-18", "1996-02-24", "33"],
  "MLS-OBJ-000BVW": ["419255", "Matthew Arana", "2010-08-29", "2010-08-28", "22"],
  "MLS-OBJ-000861": ["337443", "Cabral Carter", "2004-05-07", "2004-07-05", "31"],
  "MLS-OBJ-0002LY": ["199032", "Santiago Morales", "2007-02-09", "2001-08-27", "20"],
  "MLS-OBJ-0000DZ": ["156217", "Joe Willis", "1988-08-10", "2001-10-03", "1"],
  "MLS-OBJ-00082X": ["328865", "Max Murray", "2002-04-08", "2007-01-11", "23"],
  "MLS-OBJ-000188": ["349254", "Nolan Miller", "2004-03-08", "2004-08-03", "21"],
  "MLS-OBJ-0006W5": ["403773", "Johnny Selemani", "2008-03-16", "2008-08-16", "63"],
}));
const date = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(s) ? s.slice(0, 10) : null;
// A former team can corroborate a pinned alias only when both the exact club
// and its same-season stint are independently verified. Not an inference for
// ordinary name matches (or a substitute for the verified DOB).
const aliasTeamMatches = (player, observed, former) => observed === player.team ||
  Boolean(former && observed === former && player.verifiedSeasonTeams?.includes(former));
const name = s => typeof s === "string" ? s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[’‘]/g, "'").trim().replace(/\s+/g, " ") : "";
// ESPN roster snapshots can omit a player still present in verified match reports.
// Only pinned identities may trigger a supplemental, structured profile lookup.
function espnMissingPinnedProfiles(mls, roster, appearances) {
  const known = new Set(roster.filter(r=>date(r.dateOfBirth)).map(r=>String(r.espnId)));
  const pins = new Map();
  for (const p of mls) {
    const alias = aliases.get(p._mls?.sportecId);
    if (!alias || !date(p._mls.dateOfBirth)) continue;
    const [id, displayName, former] = alias;
    const valid = appearances.find(r=>r.espnId===id&&aliasTeamMatches(p,r.team,former)&&r.name===displayName);
    if (!known.has(id) && valid)
      pins.set(id, { espnId:id, name:displayName, team:valid.team });
  }
  return [...pins.values()];
}

function matchEspnPlayers(mls, espn) {
  const byId = new Map(), rawNames = new Map(), normalizedNames = new Map(), rosterNames = new Map();
  const add = (map, key, value) => { if (key) { if (!map.has(key)) map.set(key, new Set()); map.get(key).add(value); } };
  for (const p of espn) {
    if (!p?.espnId || !p.name || !p.team) continue;
    const id = String(p.espnId);
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(p);
    add(rawNames, p.name, id);
    for (const variant of [p.name, p.fullName]) add(normalizedNames, name(variant), id);
  }
  for (const p of mls) add(rosterNames, p.name, p._mls?.sportecId || p);
  const proposals = new Map(), owners = new Map();
  for (const p of mls) {
    const official = p._mls || {};
    const sid = official.sportecId, dob = date(official.dateOfBirth);
    const known = id => new Set(byId.get(id)?.map(x => date(x.dateOfBirth)).filter(Boolean));
    const hasTeam = id => byId.get(id)?.some(x => x.team === p.team);
    const [aliasId, aliasName, former] = aliases.get(sid) || [];
    let chosen;
    const discrepancy = dateDiscrepancies.get(sid);
    if (discrepancy) {
      const [id, displayName, mlsDob, espnDob, jersey] = discrepancy;
      const matchingRoster = byId.get(id)?.some(r => r.team === p.team && r.name === displayName &&
        date(r.dateOfBirth) === espnDob && String(r.jersey) === jersey);
      if (p.name !== displayName || dob !== mlsDob || String(official.jerseyNumber) !== jersey ||
          !matchingRoster || known(id).size !== 1 || rosterNames.get(displayName)?.size !== 1 ||
          rawNames.get(displayName)?.size !== 1) continue;
      chosen = id;
    } else if (aliasId) {
      const matches = byId.get(aliasId)?.some(r => aliasTeamMatches(p, r.team, former) && r.name === aliasName && dob && date(r.dateOfBirth) === dob);
      if (matches && known(aliasId).size === 1) chosen = aliasId;
      else continue;
    } else {
      const variants = [p.name, official.knownName, [official.firstName, official.lastName].filter(Boolean).join(" ")];
      const candidates = new Set(variants.flatMap(n => [...(normalizedNames.get(name(n)) || [])]));
      const verified = [...candidates].filter(id => {
        const dates = known(id);
        return dob && dates.size === 1 && dates.has(dob) && hasTeam(id);
      });
      if (verified.length > 1) continue;
      if (verified.length) [chosen] = verified;
      else if (rosterNames.get(p.name)?.size === 1 && rawNames.get(p.name)?.size === 1) {
        const [exact] = rawNames.get(p.name);
        const dates = known(exact);
        if (hasTeam(exact) && (!dates.size || (!dob && dates.size === 1))) chosen = exact;
      }
    }
    if (!chosen) continue;
    proposals.set(p, chosen);
    add(owners, chosen, sid || p);
  }
  return new Map([...proposals].filter(([, id]) => owners.get(id).size === 1));
}

function matchLogCoverage(observed, expected) {
  return { observed, expected, status: expected === null || observed > expected ? "unknown"
    : observed === expected ? "complete" : observed ? "partial" : "missing" };
}

// Houston's final report confirms Gillingham replaced Bond during warmups.
// ESPN's Portland box score still credits Bond with an appearance and keeper
// stats. Correct this exact stale lineup without transferring any player stats.
// https://www.houstondynamofc.com/news/houston-dynamo-fc-fall-3-1-on-the-road-to-the-portland-timbers
function correctEspnAppearance(eventId, summary) {
  if (String(eventId) !== "761933" || String(summary?.header?.id) !== "761933") return summary;
  const fixture = summary.header.competitions?.[0];
  if (String(fixture?.id) !== "761933" || Date.parse(fixture.date) !== Date.parse("2026-11-02T02:45Z")) return summary;
  const home = fixture.competitors?.find(p => p.homeAway === "home");
  const away = fixture.competitors?.find(p => p.homeAway === "away");
  if (String(home?.team?.id) !== "9723" || String(home?.score) !== "3" ||
      String(away?.team?.id) !== "6077" || String(away?.score) !== "1" || !Array.isArray(summary.rosters)) return summary;

  const houston = summary.rosters.find(t => t.team?.abbreviation === "HOU" && t.homeAway === "away");
  if (!Array.isArray(houston?.roster)) return summary;
  const bond = houston.roster.filter(p => String(p.athlete?.id) === "65434");
  const gillingham = houston.roster.filter(p => String(p.athlete?.id) === "331136");
  const appearances = p => Number(p?.stats?.find(s => s.name === "appearances")?.value);
  if (bond.length !== 1 || gillingham.length !== 1 || appearances(bond[0]) !== 1 || appearances(gillingham[0]) !== 0) return summary;
  const roster = houston.roster.flatMap(p => p === bond[0] ? [] : p === gillingham[0] ? [{
    athlete: p.athlete, starter: true, correctedFixtureAppearance: true, stats: [{ name: "appearances", value: 1 }],
  }] : [p]);
  return { ...summary, rosters: summary.rosters.map(t => t === houston ? { ...t, roster } : t) };
}

module.exports = { matchEspnPlayers, matchLogCoverage, espnMissingPinnedProfiles, correctEspnAppearance };
