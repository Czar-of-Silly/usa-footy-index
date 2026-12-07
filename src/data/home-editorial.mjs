// Wait briefly for this edition's editorial file, but never replace a lead the
// reader has already seen. Slow stories can still appear in the secondary slots.
export const HOME_LEAD_WAIT_MS = 600;
const WEEK = 7 * 864e5;
const nonempty = s => typeof s === "string" && s.trim().length > 0;
const optionalText = s => s == null || typeof s === "string";

export function freshHomeArticles(rows, {season, currentSeason, generated, now = Date.now()} = {}) {
  if (season !== currentSeason || !Array.isArray(rows) || !Number.isFinite(now)) return [];
  const published = Date.parse(generated);
  const dataTime = Number.isFinite(published) ? published : now;
  return rows.filter(a => {
    if (!a || a.season !== season || a.status !== "approved" || a.editorialSource !== "verified-data" ||
        !nonempty(a.headline) || !nonempty(a.kicker) || !optionalText(a.body) || !optionalText(a.dek)) return false;
    const created = Date.parse(a.created);
    return Number.isFinite(created) && created <= now && now-created <= WEEK && dataTime-created <= WEEK;
  }).sort((a,b) => Date.parse(b.created)-Date.parse(a.created));
}

export function settleHomeLead(previous, {rows, season, currentSeason, generated, now, timedOut = false} = {}) {
  if (previous?.season === season) return previous;
  if (rows === null && season === currentSeason && !timedOut) return null;
  const article = timedOut ? null : freshHomeArticles(rows,{season,currentSeason,generated,now})[0] ?? null;
  return {season,article};
}
