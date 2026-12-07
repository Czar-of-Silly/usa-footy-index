// Small, device-local baseline. No activity or preferences leave the browser.
import { identityKey } from "../analytics/identity.mjs";

export const VISIT_KEY = "usfi:front-page:v1:";
const score = v => (typeof v === "string" && /^\d+$/.test(v)) || (Number.isInteger(v) && v >= 0);
const visitScope = (season, club) => VISIT_KEY + season + ":" + (club || "league");
export { visitScope };

function fixtures(rows, club) {
  if (!Array.isArray(rows)) return null; // Unavailable is not an empty, verified feed.
  return rows.filter(m => m.id != null && m.home && m.away && Number.isFinite(Date.parse(m.date)) &&
    (!club || [m.home, m.away].includes(club))).map(m => {
    const { home, away, date, homeScore, awayScore, homePens, awayPens } = m;
    const completed = m.completed === true && score(homeScore) && score(awayScore);
    const scheduled = !m.completed && !m.inProgress && /^(scheduled|pre[- ]?game|status_scheduled)$/i.test(m.status || "");
    return { id: String(m.id), home, away, date, completed, scheduled, homeScore: completed ? Number(homeScore) : null,
      awayScore: completed ? Number(awayScore) : null, homePens, awayPens };
  });
}

export function visitSnapshot({ season, club = null, generated, matches, playoffs, players, now = Date.now() }) {
  if (!Number.isFinite(Date.parse(generated)) || !players?.length) return null;
  const grades = Object.create(null);
  const conflicts = new Set();
  for (const p of players) {
    const key = identityKey(p);
    if (key && p.rated && !p.departed && p.rosterConfirmed !== false && p.mins >= 450 && Number.isFinite(p.overall) && (!club || p.team === club)) {
      if (Object.hasOwn(grades,key)) { delete grades[key]; conflicts.add(key); }
      else if (!conflicts.has(key)) grades[key] = { name: p.name, grade: Math.round(p.overall) };
    }
  }
  return { v: 1, season, club, seenAt: now, generated, regular: fixtures(matches, club), playoffs: fixtures(playoffs, club), grades };
}

// One change of each kind, and no conclusions across scopes, stale grades, or missing feeds.
export function changesSinceVisit(previous, current, now = Date.now()) {
  if (previous?.v !== 1 || !current || previous.season !== current.season || previous.club !== current.club ||
      !Number.isFinite(previous.seenAt) || previous.seenAt > now) return [];
  const results = [], kickoffs = [], grades = [];
  for (const feed of ["regular", "playoffs"]) {
    if (!Array.isArray(previous[feed]) || !Array.isArray(current[feed])) continue;
    const prior = new Map(previous[feed].filter(m => m && m.id).map(m => [m.id, m]));
    for (const m of current[feed]) {
      const old = prior.get(m.id);
      const kickoff = Date.parse(m.date);
      if (m.completed && !old?.completed && (old || kickoff >= previous.seenAt) && kickoff <= now) {
        results.push({ type: "result", feed, ...m });
      } else if (m.scheduled && kickoff > now && (!old?.scheduled || Date.parse(old.date) !== kickoff) && !old?.completed) {
        kickoffs.push({ type: "kickoff", feed, ...m });
      }
    }
  }
  if (Date.parse(current.generated) > Date.parse(previous.generated) && previous.grades && typeof previous.grades === "object") {
    for (const [key, p] of Object.entries(current.grades)) {
      const old = Object.hasOwn(previous.grades, key) ? previous.grades[key]?.grade : null;
      if (Number.isFinite(old) && p.grade - old >= 3) grades.push({ type: "grade", ...p, old });
    }
  }
  return [results.sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0],
    kickoffs.sort((a, b) => Date.parse(a.date) - Date.parse(b.date))[0],
    grades.sort((a, b) => (b.grade - b.old) - (a.grade - a.old) || a.name.localeCompare(b.name))[0]].filter(Boolean);
}

// A same-edition, same-club comparison needs two successful rating snapshots.
export function clubGradeMover(previous, current, now = Date.now()) {
  if (previous?.v !== 1 || current?.v !== 1 || !current.club ||
      current.club !== previous.club || current.season !== previous.season ||
      !Number.isFinite(previous.seenAt) || previous.seenAt > now ||
      !(Date.parse(current.generated) > Date.parse(previous.generated))) return null;
  const candidates = [];
  for (const [key, row] of Object.entries(current.grades || {})) {
    const old = previous.grades?.[key]?.grade;
    if (!Number.isFinite(old) || !Number.isFinite(row.grade) || !row.name) continue;
    const delta = row.grade - old;
    if (Math.abs(delta) >= 3) candidates.push({ name: row.name, old, grade: row.grade, delta });
  }
  return candidates.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name))[0] ?? null;
}

// Takes only the canonical Scout fixture index: no projected scores or placeholder kickoffs.
export function clubVisitFixtures(index, club, now = Date.now()) {
  if (!club || !index || !Number.isFinite(now)) return { last: null, next: null };
  const date = f => Date.parse(f?.date);
  const own = f => f && f.home !== f.away && [f.home, f.away].includes(club) && Number.isFinite(date(f));
  const order = (a,b) => date(a)-date(b) || String(a.id).localeCompare(String(b.id));
  const finals = (index.finals || []).filter(f => own(f) && date(f) <= now && f.completed === true &&
    [f.homeScore, f.awayScore].every(n => Number.isSafeInteger(n) && n >= 0));
  const upcoming = (index.upcoming || []).filter(f => own(f) && date(f) > now && !f.completed && !f.inProgress &&
    !/postpon|cancel|abandon|suspend/i.test(f.status || ''));
  const pack = game => game ? { game, phase: game.competition === 'playoffs' ? 'playoff' : 'regular-season' } : null;
  return { last: pack(finals.sort((a,b)=>order(b,a))[0]), next: pack(upcoming.sort(order)[0]) };
}
