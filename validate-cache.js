// validate-cache.js — fail-closed validation of public/data/mls-cache.json
// Exit 1 on any problem so CI never commits a broken cache.
//   node validate-cache.js            (validates public/data/mls-cache.json)
//   node validate-cache.js path.json  (validates another file)
const fs = require("fs");
const { dirname, join } = require("path");
const { validShotEvidence } = require("./src/data/current-shots.js");
const { leagueMatches } = require("./src/data/playoffs.js");
const { requireFeedSeason, dateInSeason } = require("./src/data/feed-season.js");
const expectedSeason = requireFeedSeason();
const path = process.argv[2] || "public/data/mls-cache.json";
if (!fs.existsSync(path)) { console.log("❌ " + path + " not found"); process.exit(1); }
const c = JSON.parse(fs.readFileSync(path, "utf8"));
const problems = [];
const warn = [];
const now = Date.now();
const isDate = (s) => typeof s === "string" && Number.isFinite(Date.parse(s));
const badStr = (v) => v === "null" || v === "undefined" || v === "NaN";

// ── header
if (!isDate(c.generated)) problems.push("generated is not a valid ISO date: " + JSON.stringify(c.generated));
else if (now - Date.parse(c.generated) > 2 * 864e5) warn.push("generated is more than 2 days old (" + c.generated + ")");
else if (Date.parse(c.generated) - now > 3600e3) problems.push("generated is in the future: " + c.generated);
if (!Array.isArray(c.dataSources) || !c.dataSources.length) problems.push("dataSources missing or empty");
if (c.season !== expectedSeason.id) problems.push("cache season does not match enabled season " + expectedSeason.id);

// ── players
const ps = Array.isArray(c.players) ? c.players : [];
if (ps.length < 700) problems.push("only " + ps.length + " players (expected 700+)");
const seen = new Map();
let literalNull = 0, missingReq = 0;
ps.forEach((p, i) => {
  if (!p || typeof p !== "object") { problems.push("player[" + i + "] is not an object"); return; }
  if (!p.n || !p.t || !p.p) missingReq++;
  if ((c.shotEvidenceVersion === 1 && !Object.hasOwn(p,"shotSource")) || !validShotEvidence(p)) problems.push("Inconsistent shot counts or source for " + p.n);
  const k = (p.n || "") + "|" + (p.t || "");
  if (seen.has(k)) problems.push("duplicate player: " + k); else seen.set(k, i);
  for (const [f, v] of Object.entries(p)) {
    if (badStr(v)) { literalNull++; if (literalNull <= 5) problems.push("player " + p.n + " has literal '" + v + "' in " + f); }
    if (typeof v === "number" && !Number.isFinite(v)) problems.push("player " + p.n + " has non-finite " + f);
  }
  if (Array.isArray(p.matchLog) && p.matchLog.some(m => !dateInSeason(m?.date, expectedSeason)))
    problems.push("player " + p.n + " match log is outside the enabled season");
  if (p.m != null && (p.m < 0 || p.m > expectedSeason.regularSeasonMatches * 90 * 1.2)) problems.push("player " + p.n + " impossible minutes " + p.m);
});
if(c.ratingMethod==="verified-coverage-v1") {
  const seenProviderIds=new Map();
  for(const p of ps) {
    if(!p || typeof p!=="object")continue;
    if(p.gradeCoverageVersion!==1)problems.push("Unversioned rating data: "+p.n);
    for(const provider of ["espn","asa","sportec","opta"]){
      const id=p.ids?.[provider];
      if(id==null||id==="")continue;
      const key=provider+":"+id;
      if(seenProviderIds.has(key))problems.push("Duplicate verified provider identity: "+p.n+" / "+seenProviderIds.get(key)+" ("+key+")");
      else seenProviderIds.set(key,p.n);
    }
    if(p.salary>0||p.guaranteedComp>0||p.baseSalary>0) {
      if(p.salarySource!=="MLSPA"||!isDate(p.salaryAsOf)||p.salaryAsOf!==c.salaryGuide?.asOf)
        problems.push("Compensation without a matching dated guide record: "+p.n);
    }
  }
}
if (missingReq) problems.push(missingReq + " players missing n/t/p");
if (literalNull > 5) problems.push("(" + (literalNull - 5) + " more literal null/undefined strings)");

// ── standings
const st = Array.isArray(c.standings) ? c.standings : [];
if (st.length !== 30) problems.push("standings has " + st.length + " rows (expected 30)");
const teams = new Set();
for (const s of st) {
  if (!s.team || !s.name) { problems.push("standings row missing team/name"); continue; }
  if (teams.has(s.team)) problems.push("duplicate standings team " + s.team); teams.add(s.team);
  if (expectedSeason.table !== "single-table" && !["Eastern", "Western"].includes(s.conf))
    problems.push(s.team + " bad conf " + s.conf);
  if (expectedSeason.table === "single-table" && s.leagueRank != null &&
      (!Number.isInteger(s.leagueRank) || s.leagueRank < 1 || s.leagueRank > st.length))
    problems.push(s.team + " invalid official league rank");
  for (const f of ["w", "d", "l", "pts", "gf", "ga"]) if (!Number.isInteger(s[f]) || s[f] < 0) problems.push(s.team + " bad " + f + "=" + s[f]);
  if (Number.isInteger(s.w) && Number.isInteger(s.d) && Number.isInteger(s.pts) && s.pts !== 3 * s.w + s.d) problems.push(s.team + " pts " + s.pts + " != 3W+D " + (3 * s.w + s.d));
  if (Number.isInteger(s.w) && s.w + s.d + s.l > expectedSeason.regularSeasonMatches) problems.push(s.team + " played " + (s.w + s.d + s.l) + " games");
}

// Scoped club and match evidence is present on current-format snapshots only.
if (c.clubSeasonStats != null) {
  const ledger = c.clubSeasonStats;
  const observed = Object.entries(ledger.clubs || {});
  const validCount = x => x === null || (Number.isInteger(x) && x >= 0);
  if (ledger.season !== c.season || observed.length !== teams.size || observed.some(([t]) => !teams.has(t)))
    problems.push("Club scoring does not cover the configured season and clubs");
  for (const [club, rows] of observed) {
    const table = st.find(row => row.team === club);
    if (!Array.isArray(rows) || new Set(rows.map(row => row?.id)).size !== rows.length ||
        rows.some(row => !/^MLS-OBJ-[A-Z0-9]+$/.test(row?.id ?? "") || ![row.g,row.a,row.games].every(validCount))) {
      problems.push("Malformed or duplicate club scoring row: " + club);
      continue;
    }
    if (table && (rows.reduce((s,r)=>s+(r.g??0),0)>table.gf || rows.reduce((s,r)=>s+(r.a??0),0)>table.gf))
      problems.push("Player scoring exceeds table goals for " + club);
  }
  const matchIds = new Map(), espnIds = new Map();
  for (const p of ps) {
    if (!p) continue;
    if ((p.m > 0 && !["ASA","MLS"].includes(p.minutesSource)) || p.available !== (p.m > 0))
      problems.push("Season minutes are not sourced for " + p.n);
    const eventIds=new Set();
    for (const m of p.matchLog || []) {
      if (!m || (m.mins !== null && (m.source !== "MLS" || !Number.isInteger(m.mins) || m.mins < 0 || m.mins > 130 ||
          !/^MLS-MAT-[A-Z0-9]+$/.test(m.matchId || "") || !/^\d+$/.test(m.eventId || "") ||
          !teams.has(m.club) || !teams.has(m.opp) || m.club === m.opp || !["H","A"].includes(m.ha)))) {
        problems.push("Match minutes are not sourced for " + p.n);
        continue;
      }
      if (m.eventId) {
        if (eventIds.has(m.eventId)) problems.push("Duplicate player match for " + p.n);
        eventIds.add(m.eventId);
      }
      if (m.matchId) {
        if ((matchIds.has(m.matchId) && matchIds.get(m.matchId)!==m.eventId) ||
            (espnIds.has(m.eventId) && espnIds.get(m.eventId)!==m.matchId))
          problems.push("Conflicting MLS fixture identity: " + m.matchId);
        matchIds.set(m.matchId,m.eventId);
        espnIds.set(m.eventId,m.matchId);
      }
    }
  }
}

// ── matches / fixtures
const ms = Array.isArray(c.matches) ? c.matches : [];
const mids = new Set();
const league = new Set(leagueMatches(ms, c.season));
let playoffFinals = new Map();
// The regular snapshot still carries a legacy score strip. The separately refreshed,
// authoritative playoff feed may already have finalized a game the strip shows as live.
if (c.season === 2026) try {
  const p = JSON.parse(fs.readFileSync(join(dirname(path), "playoffs-2026.json"), "utf8"));
  if (p.season === c.season && Array.isArray(p.games)) {
    playoffFinals = new Map(p.games.filter(g => g.completed && g.round &&
      [g.home,g.away].includes(g.winner) && [g.homeScore,g.awayScore].every(v => Number.isInteger(v) && v >= 0)
    ).map(g => [String(g.id), g]));
  }
} catch {} // absent or invalid sidecar never exempts a fixture
function supersededPlayoff(m) {
  const g = playoffFinals.get(String(m.id));
  return !league.has(m) && g?.home === m.home && g?.away === m.away && Date.parse(g.date) === Date.parse(m.date);
}
for (const m of ms) {
  if (!isDate(m.date)) { problems.push("match " + m.id + " invalid date " + m.date); continue; }
  if (!dateInSeason(m.date, expectedSeason)) problems.push("match " + m.id + " is outside the enabled season");
  if (m.id) { if (mids.has(m.id)) problems.push("duplicate match id " + m.id); mids.add(m.id); }
  if (!m.home || !m.away) problems.push("match " + m.id + " missing teams");
  if (teams.size && (!teams.has(m.home) || !teams.has(m.away))) warn.push("match " + m.id + " team not in standings: " + m.home + "/" + m.away);
  const t = Date.parse(m.date);
  if (m.completed) {
    if (!Number.isFinite(+m.homeScore) || !Number.isFinite(+m.awayScore)) problems.push("completed match " + m.id + " has non-numeric score");
    if (t > now) problems.push("match " + m.id + " completed but kicks off in the future " + m.date);
  } else {
    // A non-completed fixture with a past kickoff is only valid if its status explains why
    // (postponed, suspended, cancelled, etc.) — anything else past kickoff and still
    // "upcoming" means the completed/score fields never got filled in.
    const NON_COMPLETING_STATUS = /postpon|suspend|cancel|abandon|delay/i;
    if (t < now - 3 * 3600e3 && !NON_COMPLETING_STATUS.test(m.status || "") && !supersededPlayoff(m)) {
      problems.push("fixture " + m.id + " " + m.home + "-" + m.away + " marked upcoming but dated " + m.date + " (status: " + (m.status || "none") + ")");
    }
  }
}

// ── report
for (const w of warn) console.log("  ⚠️  " + w);
if (problems.length) {
  console.log("\n🚨 CACHE VALIDATION FAILED — " + problems.length + " problem(s):");
  problems.slice(0, 40).forEach(p => console.log("   • " + p));
  if (problems.length > 40) console.log("   … " + (problems.length - 40) + " more");
  process.exit(1);
}
console.log("✅ cache valid: " + ps.length + " players, " + st.length + " teams, " + ms.length + " matches, generated " + c.generated);
