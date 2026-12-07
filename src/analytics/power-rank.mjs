import { powerScore } from "./archive.mjs";
import formSource from "../data/team-form.js";
import standingsOrder from "./standings.js";

// Only compare movement with snapshots using this exact ranking method.
export const POWER_RANK_METHOD = "league-wide-verified-form-v1";

/** Calculate once over the full league. A UI filter may hide rows, never rerank them. */
export function buildPowerRankings(teams, standings, { formData, season } = {}) {
  const grades = new Map(teams.filter(t => t.count > 0 && Number.isFinite(t.overall)).map(t => [t.abbr, t]));
  const clubs = standings.filter(s => s.team && Number.isFinite(s.pts));
  const clubsByTeam = new Map(clubs.map(s => [s.team, s]));
  const maxPts = Math.max(1, ...clubs.map(s => s.pts));
  const rows = clubs.flatMap(s => {
    const t = grades.get(s.team);
    if (!t) return [];
    const form = formData ? formSource.publishedClubForm(formData, season, s) : null;
    const normPts = 100 * s.pts / maxPts;
    const formScore = form ? 100 * form.recent / (form.results.length * 3) : null;
    const { value, reduced, weights } = powerScore({ normPts, normGrade: t.overall, formScore });
    const unrounded = normPts * weights.points + t.overall * weights.grade + (formScore ?? 0) * weights.form;
    return [{
      ...t, name: s.name || t.name || s.team, conf: s.conf || t.conf,
      pts: s.pts, w: s.w, dr: s.d, l: s.l, power: value, unrounded, powerReduced: reduced,
    }];
  });
  rows.sort((a, b) => b.power - a.power || b.unrounded - a.unrounded ||
    standingsOrder.compareMlsStandings(clubsByTeam.get(a.abbr), clubsByTeam.get(b.abbr)) || a.abbr.localeCompare(b.abbr));
  return rows.map(({ unrounded, ...row }, index) => ({ ...row, powerRank: index + 1 }));
}

export function powerFormClubs(rows) {
  return rows.filter(t => !t.powerReduced).map(t => t.abbr).sort().join(",");
}

export function comparablePowerSnapshots(history, rows) {
  const formClubs = powerFormClubs(rows);
  return (history || []).filter(h => h?.powerMethod === POWER_RANK_METHOD && h.powerFormClubs === formClubs);
}
