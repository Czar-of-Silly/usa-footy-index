// src/data/roster-join.js — how a roster player claims a provider's source row.
//
// CommonJS and Node-only, like src/data/http.js: required by fetch-data.js, never bundled.
//
// THE INVARIANT
//   A provider source row is never assigned to more than one distinct roster identity.
//
// Phase 6D enforced a weaker version of this and shipped a hole. The claim map compared claimants by
// DISPLAY NAME, so two roster players who share a name were treated as the same claimant and both
// received the row. In the live 2026 cache that gave both "Tiago" entries — two distinct Opta
// players — the single ASA record XVqKLXRaQ0, its stats and its identity. Assigning one provider
// identity to two people is precisely the false join the phase existed to remove.
//
// TWO RULES, BOTH NECESSARY
//   1. A claimant is identified by a stable within-season roster id (sportecId, else optaId), never
//      by its display name. Two rows that share a name are two claimants.
//   2. A display name held by more than one ROSTER row cannot be used for an exact-name lookup at
//      all — the name does not name one person, so it cannot fetch one person's data. (The mirror of
//      the existing rule for names held by more than one SOURCE row.)
//
// Rule 2 alone would fix Tiago; rule 1 alone would not. Together they also close the case where two
// differently-named roster rows reach the same source row by any future path.
//
// THE GENERIC FINDER STILL REFUSES: fuzzy matching, accent folding, surname heuristics, team-based inference,
// birth-date inference, and name+club synthetic identity keys. Where identity cannot be proven the
// fields stay unavailable — which is an answer, not a gap to fill.
"use strict";

// A claimant key identifies a ROW, and is not a claim about who that row is. sportecId and optaId
// are the provider's own within-season ids (present on 1010 of 1010 current rows); the positional
// fallback exists only so a row with neither still cannot be confused with its neighbour.
function claimantKey(rp, index) {
  const m = (rp && rp._mls) || {};
  if (m.sportecId) return "sportec:" + m.sportecId;
  if (m.optaId) return "opta:" + m.optaId;
  return "#" + index;
}

// ASA rows carry their own player_id, so ownership is keyed by it rather than by the map entry that
// happened to reach it. Other sources have no id; the value itself identifies the row.
function sourceKey(v) {
  if (v && typeof v === "object" && v.asaId) return "asa:" + v.asaId;
  return v;
}

function nameCounts(roster, nameOf) {
  const get = typeof nameOf === "function" ? nameOf : (r => r && r.name);
  const c = Object.create(null);
  for (const r of roster || []) { const n = get(r); if (n != null && n !== "") c[n] = (c[n] || 0) + 1; }
  return c;
}

// Build the lookup used throughout one import run.
//   find(rp, index, ...maps) -> the source row, or null
// `opts.idLookup(rp)` may return a source row matched on a verified provider id the roster row
// already carries. That is the only thing allowed to resolve a duplicate display name, because it
// is the only evidence that distinguishes the two people. Nothing supplies it yet — the ASA id is
// currently discovered BY this lookup — so today a duplicate name simply resolves to nothing.
function createFinder(roster, opts) {
  const o = opts || {};
  const getName = o.nameOf || (r => r && r.name);
  const log = o.log || (() => {});
  const counts = nameCounts(roster, getName);
  const claims = new Map();                 // sourceMap -> Map<sourceKey, claimantKey>
  const stats = { duplicateRosterName: 0, alreadyClaimed: 0, resolvedById: 0, resolvedByName: 0 };

  function find(rp, index, ...maps) {
    const name = getName(rp);
    const claimant = claimantKey(rp, index);

    // 1. a verified id the roster row already carries beats everything, and is the only way past a
    //    duplicate display name
    if (typeof o.idLookup === "function") {
      const hit = o.idLookup(rp);
      if (hit !== undefined && hit !== null) {
        for (const m of maps) if (m && Object.values(m).indexOf(hit) >= 0) { stats.resolvedById++; return hit; }
      }
    }

    if (name == null || name === "") return null;

    // 2. a name shared by two roster rows names neither of them
    if (counts[name] > 1) {
      stats.duplicateRosterName++;
      log(`  [JOIN] "${name}" is carried by ${counts[name]} roster players and no provider id distinguishes them — no name-matched source data for ${claimant}`);
      return null;
    }

    for (const m of maps) {
      if (!m) continue;
      if (!Object.prototype.hasOwnProperty.call(m, name)) continue;
      const v = m[name];
      if (v === undefined || v === null) continue;

      // 3. one source row, one roster identity
      const k = sourceKey(v);
      let seen = claims.get(m);
      if (!seen) { seen = new Map(); claims.set(m, seen); }
      const prior = seen.get(k);
      if (prior !== undefined && prior !== claimant) {
        stats.alreadyClaimed++;
        log(`  [JOIN] refused: source row ${typeof k === "string" ? k : "(unkeyed)"} is already held by ${prior}, also requested by ${claimant} ("${name}")`);
        return null;
      }
      seen.set(k, claimant);
      stats.resolvedByName++;
      return v;
    }
    return null;
  }

  find.stats = stats;
  find.counts = counts;
  find.claimantKey = claimantKey;
  return find;
}

// Verified naming variants, checked against the MLS and ASA names and full birth dates.
// Always recheck DOB at runtime; a mapped ID is not transferable to another roster identity.
const ASA_ALIASES = new Map(Object.entries({
  "MLS-OBJ-0000NB": "zeQZXXm15K", // Jake Davis: ASA has two IDs with the same name and DOB; this is the MLS row.
  "MLS-OBJ-000396": "vzqowm7qap", // Leo / Lionel Messi
  "MLS-OBJ-000BW1": "e7MzJV2GMr", // Nicolás Fernández Mercau / Nicolás Fernández
  "MLS-OBJ-0007SK": "aDQ0aG9pME", // Alexey / Aleksey Miranchuk
  "MLS-OBJ-0007VO": "4wM4J0KNqj", // João Peglow / Peglow
  "MLS-OBJ-000BFS": "NWMWoG7LMl", // Iago Teodoro da Silva Nogueira / Iago
  "MLS-OBJ-0007ZM": "7VqGLJn6Qv", // Hennadii / Hennadiy Synchuk
  "MLS-OBJ-000DAY": "vzqodKdZQa", // Capita Capemba / Capita
  "MLS-OBJ-000CS0": "Oa5wAe74Q1", // Cheikh Sabaly / Cheick Tidiane Sabaly
  "MLS-OBJ-00081M": "vzqodWY7Qa", // Alejandro Alvarado / Alejandro Alvarado Jr.
  "MLS-OBJ-00000M": "NPqxx91gq9", // Jay / Ajani Fortune
  "MLS-OBJ-000EGF": "Oa5wd2W9q1", // Elias Achouri / Mohamed Elias Achouri
  "MLS-OBJ-000BHU": "xW5p7LWlMg", // Luighi / Luighi Hanri
  "MLS-OBJ-0007WB": "ljqELGYo5x", // Will / William Reilly
  "MLS-OBJ-0001EW": "KAqBvvRmqb", // Abdul Shakur Mohammed / Shakur Mohammed
  "MLS-OBJ-0001ET": "4wM4JZezqj", // Dagur Thórhallsson / Dagur Dan Thórhallsson
  "MLS-OBJ-000CLO": "Vj58l1ZD58", // Juan José Arias / Juan Arias
  "MLS-OBJ-0006RY": "ljqE9kzoqx", // Mamadou Dieng / Dieng Mamadou
  "MLS-OBJ-00077T": "2lqR7A8JQr", // Bernardo Rhein / Bernardo Rhein Goncalves
  "MLS-OBJ-000CTI": "jYQJg6lWMG", // Agustín / Augustin Anello
}));
// These verified joins have provider DOB discrepancies. Pin the observed names,
// dates, and IDs rather than accepting different dates in the generic matcher.
const ASA_DATE_DISCREPANCIES = new Map(Object.entries({
  "MLS-OBJ-000CL4": ["0x5gJBgZM7", "Donavan Phillip", "2005-01-04", "2005-04-01"],
  "MLS-OBJ-000B7U": ["0x5gLogrq7", "Gonzalo Tapia", "2002-02-18", "2002-02-16"],
  "MLS-OBJ-0007SY": ["wvq9eLBwqW", "Alhassan Yusuf", "2000-07-20", "2000-07-18"],
  // ASA uses the full surname for the same Colombian SKC center back.
  "MLS-OBJ-0007NJ": ["gOMnY6XOQw", "Moisés Mosquera", "2001-04-24", "2001-05-24", "Moises Castillo Mosquera"],
}));
const asaBirthDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value) ? value.slice(0, 10) : null;
const asaName = value => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/ł/g, "l").replace(/[‘’]/g, "'").trim().replace(/\s+/g, " ");

function matchAsaPlayers(roster, directory) {
  const byId = new Map(), byName = new Map(), byNameAndBirth = new Map();
  const add = (map, key, entry) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(entry);
  };
  const key = (name, birth) => JSON.stringify([asaName(name), birth]);
  for (const p of directory) {
    if (!p?.player_id || !p.player_name) continue;
    byId.set(p.player_id, p);
    add(byName, p.player_name, p);
    const birth = asaBirthDate(p.birth_date);
    if (birth) add(byNameAndBirth, key(p.player_name, birth), p);
  }
  const names = nameCounts(roster);
  const proposals = new Map();
  const owners = new Map();
  roster.forEach((r, i) => {
    const m = r._mls || {};
    const birth = asaBirthDate(m.dateOfBirth);
    const alias = ASA_ALIASES.get(m.sportecId);
    const discrepancy = ASA_DATE_DISCREPANCIES.get(m.sportecId);
    let id;
    if (discrepancy) {
      const [asaId, name, mlsBirth, asaBirth, asaDisplayName = name] = discrepancy;
      const p = byId.get(asaId);
      if (names[name] !== 1 || byName.get(asaDisplayName)?.length !== 1 || p?.player_name !== asaDisplayName ||
          r.name !== name || birth !== mlsBirth || asaBirthDate(p.birth_date) !== asaBirth) return;
      id = asaId;
    } else if (alias) {
      if (birth && asaBirthDate(byId.get(alias)?.birth_date) === birth) id = alias;
      else return; // A failed verification must not fall back to a different person.
    } else {
      const legalName = [m.firstName, m.lastName].filter(Boolean).join(" ");
      const variants = new Set([r.name, legalName, m.knownName].filter(Boolean).map(n => key(n, birth)));
      const candidates = new Set(birth ? [...variants].flatMap(k => (byNameAndBirth.get(k) || []).map(p => p.player_id)) : []);
      if (candidates.size > 1) return;
      if (candidates.size === 1) [id] = candidates;
      else {
        // Preserve the legacy unique exact-name match when one DOB is unavailable.
        const exact = byName.get(r.name);
        if (names[r.name] !== 1 || exact?.length !== 1 || (birth && asaBirthDate(exact[0].birth_date))) return;
        id = exact[0].player_id;
      }
    }
    proposals.set(r, id);
    if (!owners.has(id)) owners.set(id, new Set());
    owners.get(id).add(claimantKey(r, i));
  });
  // Reject both sides of an identity collision, regardless of input order.
  return new Map([...proposals].filter(([, id]) => owners.get(id).size === 1));
}

module.exports = { createFinder, claimantKey, sourceKey, nameCounts, matchAsaPlayers };
