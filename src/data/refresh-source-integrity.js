// Compare only snapshots from the same deliberately selected season. Values may
// be corrected when verified against current evidence; lost identities need review.
const { isDeepStrictEqual } = require("node:util");
const { validatedGuideDate, applySalaryGuide } = require("./salary-identity.js");
const { clubSeasonStats } = require("./club-season.js");
const { validateOptaCache } = require("./feed-season.js");

const publishedMoney = p => p?.salarySource === "MLSPA" && Number.isFinite(p.guaranteedComp) && p.guaranteedComp >= 0;
const identity = p => p?.sportecId;
const hasMinutes = row => row?.source === "MLS" && Number.isInteger(row.mins) && row.mins >= 0 && row.mins <= 130 &&
  /^MLS-MAT-[A-Z0-9]+$/.test(row.matchId || "") && /^\d+$/.test(row.eventId || "");
const playerMatchKey = (p, m) => [identity(p), m.eventId, m.matchId].join("|");
const clubStintKey = (club,p) => club + "|" + p.id;
const nameKey = s => String(s ?? "").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().trim().replace(/\s+/g," ");
const salaryKey = row => JSON.stringify([nameKey(row.club), nameKey(row.firstName), nameKey(row.lastName)]);
const counts = (rows, key) => {
  const used=new Map();
  for (const row of rows) { const k=key(row); used.set(k,(used.get(k)||0)+1); }
  return used;
};

function preserveMinutes(previous, cache) {
  const keys = c => new Set(c.players.flatMap(p=>identity(p)?(p.matchLog||[]).filter(hasMinutes).map(m=>playerMatchKey(p,m)):[]));
  const prior=keys(previous), current=keys(cache);
  const missing=[...prior].filter(k=>!current.has(k));
  if (missing.length) throw new Error("Official match-minute evidence disappeared for " + missing.length + " player-match rows (e.g. " + missing[0] + ")");
}

function preserveClubStints(previous, cache) {
  const keys = c => new Set(Object.entries(c.clubSeasonStats?.clubs||{}).flatMap(([club,rows])=>rows.map(r=>clubStintKey(club,r))));
  const prior=keys(previous), current=keys(cache);
  const missing=[...prior].filter(k=>!current.has(k));
  if (missing.length) throw new Error("Verified Opta club stints disappeared for " + missing.length + " players/clubs (e.g. " + missing[0] + ")");
}

function verifyClubStints(cache, stats, roster, season) {
  validateOptaCache(stats,season);
  if (!isDeepStrictEqual(cache.clubSeasonStats,clubSeasonStats(stats,roster,season.id,season.providers.opta.year)))
    throw new Error("Club scoring ledger does not match verified Opta player/club stints");
  for (const p of cache.players) {
    const stints=stats.scoringStints?.[identity(p)] || [];
    const unique=[...new Map(stints.map(r=>[r.team_id,r])).values()];
    if (!unique.length) continue;
    for (const [sourceField,publishedField] of [["goals","g"],["assists","as"]]) {
      if (!unique.every(s=>Number.isInteger(s[sourceField]) && s[sourceField]>=0)) continue;
      if (unique.reduce((sum,s)=>sum+s[sourceField],0)!==p[publishedField])
        throw new Error("Verified club stints do not reconcile with " + publishedField + " for " + (p.n || identity(p)));
    }
  }
}

function verifySalary(cache, guide, roster, previous, priorGuide) {
  const currentDate=validatedGuideDate(guide,cache.season);
  const priorDate=previous?.salaryGuide?.asOf;
  if (previous && priorDate && validatedGuideDate(priorGuide,previous.season)!==priorDate)
    throw new Error("Prior accepted salary guide does not match its published date");
  if (priorDate && (!currentDate || currentDate<priorDate))
    throw new Error("Dated salary guide went missing or regressed");
  if (currentDate && (guide.playerCount!==guide.players.length || !guide.players.length))
    throw new Error("Dated salary guide row count is incomplete");
  const expected={season:cache.season,players:cache.players.map(p=>({...p}))};
  applySalaryGuide(expected,guide,roster);
  const fields=["baseSalary","guaranteedComp","salary","salaryAsOf","salarySource"];
  if (!isDeepStrictEqual(expected.salaryGuide,cache.salaryGuide) ||
      expected.players.some((row,i)=>fields.some(k=>row[k]!==cache.players[i][k])))
    throw new Error("Published salary matches do not reproduce from the dated MLSPA guide and roster");
  if (!currentDate || currentDate!==priorDate) return;
  const oldKeys=counts(priorGuide.players,salaryKey), newKeys=counts(guide.players,salaryKey);
  const removed=[...oldKeys].reduce((n,[k,v])=>n+Math.max(0,v-(newKeys.get(k)||0)),0);
  if (removed) throw new Error("Same-date MLSPA guide lost " + removed + " source rows ("+priorGuide.players.length+" → "+guide.players.length+")");
  const current=new Map(cache.players.filter(identity).map(p=>[identity(p),p]));
  const missing=previous.players.filter(p=>{
    if (!identity(p)||!publishedMoney(p)||p.salaryAsOf!==priorDate) return false;
    const next=current.get(identity(p));
    // A known club change can legitimately end the original dated club match.
    return !next || (next.t===p.t && (!publishedMoney(next)||next.salaryAsOf!==currentDate));
  });
  if (missing.length) throw new Error("Same-date MLSPA guide lost " + missing.length + " prior matched salaries (e.g. " + missing[0].n + ")");
}

function assertRefreshSources(cache,{ previous, priorGuide, guide, stats, roster, season }) {
  const prior=previous?.season===cache.season ? previous : null;
  if (prior) {
    preserveMinutes(prior,cache);
    preserveClubStints(prior,cache);
  }
  verifyClubStints(cache,stats,roster,season);
  verifySalary(cache,guide,roster,prior,priorGuide);
}

module.exports = { assertRefreshSources };
