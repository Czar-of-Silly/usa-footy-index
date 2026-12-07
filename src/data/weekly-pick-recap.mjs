import { scoutChoices, scoutIdentity, scoutPickResult } from "./scout-picks.mjs";

const easternDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
});
const dates = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", month: "short", day: "numeric", year: "numeric",
});
const DAY = 86400000;
const isoDay = date => date.toISOString().slice(0,10);

export function scoutWeek(kickoff) {
  const date = new Date(kickoff);
  if (kickoff==null||!Number.isFinite(date.getTime())) return null;
  const p = Object.fromEntries(easternDay.formatToParts(date).map(x=>[x.type,x.value]));
  // Treat the Eastern calendar day as a synthetic UTC date for arithmetic.
  // A change to DST cannot make a Monday-to-Sunday week longer or shorter.
  const day = new Date(p.year+"-"+p.month+"-"+p.day+"T00:00:00Z");
  const start = new Date(day.getTime()-((day.getUTCDay()+6)%7)*DAY);
  const end = new Date(start.getTime()+6*DAY);
  return {key:isoDay(start),end:isoDay(end),label:dates.formatRange?dates.formatRange(start,end):dates.format(start)+" – "+dates.format(end)};
}

// Pure projection of device-local picks onto the site's verified results.
// Never score unverified, mismatched, or contradictory results.
export function weeklyPickRecaps({season,picks=[],verifiedFinals=[],now=Date.now()}) {
  const finalsByKey = new Map();
  for (const f of verifiedFinals) {
    if (f?.completed!==true||!(Date.parse(f.date)<=now)) continue;
    const id = scoutIdentity(f.season??season,f);
    if (id) {
      if (!finalsByKey.has(id)) finalsByKey.set(id,[]);
      finalsByKey.get(id).push(f);
    }
  }
  const weeks = new Map();
  const unique = new Map();
  for (const p of picks) {
    if (p?.season!==String(season)||!p.key||scoutIdentity(season,p)!==p.key||
        !scoutChoices(p).includes(p.choice)||!Number.isFinite(p.savedAt)||!(p.savedAt<Date.parse(p.date))) continue;
    if (!unique.has(p.key)||unique.get(p.key).savedAt<p.savedAt) unique.set(p.key,p);
  }
  for (const p of unique.values()) {
    const finals = finalsByKey.get(p.key)||[];
    const result = scoutPickResult(p,finals);
    // Only an actual verified match can move a pick to a corrected kickoff
    // week; until then preserve the week dated on the saved pick.
    const sameKickoff = result&&finals.every(f=>Date.parse(f.date)===Date.parse(finals[0].date));
    const kickoff = sameKickoff?finals[0].date:p.date;
    const week = scoutWeek(kickoff);
    if (!week) continue;
    if (!weeks.has(week.key)) weeks.set(week.key,{...week,correct:0,settled:0,pending:0,upcoming:0,rows:[]});
    const group = weeks.get(week.key);
    const status = result?"settled":Date.parse(p.date)>now?"upcoming":"pending";
    group.rows.push({pick:p,kickoff,result,status});
    group[status]++;
    if (result?.correct) group.correct++;
  }
  const ordered = [...weeks.values()].sort((a,b)=>b.key.localeCompare(a.key));
  for (const w of ordered) w.rows.sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff)||a.pick.key.localeCompare(b.pick.key));
  return ordered;
}

export function recapShareLine(week) {
  if (!week?.settled) return null;
  return week.correct+" of "+week.settled+" verified "+(week.settled===1?"pick":"picks")+" correct";
}
