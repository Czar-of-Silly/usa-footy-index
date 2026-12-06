// Fetch and validate the already-announced schedule only; never writes the active MLS cache.
const fs = require("node:fs");
const { seasonConfig } = require("../src/season/catalog.js");
const SPRINT = seasonConfig("2027-sprint");
const teamAliases = { NYCFC: "NYC", NYRB: "RBNY", SJE: "SJ", LAG: "LA", NER: "NE", NSC: "NSH", STLC: "STL", SDFC: "SD", FCC: "CIN", STLFC: "STL", ATLUTD: "ATL" };
const easternDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year:"numeric", month:"2-digit", day:"2-digit" });

function sprintFixtures(data, teams) {
  const scope = SPRINT.scheduleProviders.espn;
  if (!Array.isArray(data?.events) || data.events.length >= 1000) throw Error("Incomplete Sprint scoreboard");
  const clubs = new Map(teams.map(t => [t.abbr, { ...t, home: 0, away: 0 }]));
  const code = t => { const ab = t?.abbreviation; return Object.hasOwn(teamAliases, ab) ? teamAliases[ab] : ab; };
  const pairs = new Set(), ids = new Set(), fixtures = [];
  for (const ev of data.events) {
    if (ev?.season?.year !== scope.year || Number(ev.season.type) !== scope.seasonType || ev.season.slug !== scope.slug) continue;
    const match = ev.competitions?.[0], date = ev.date;
    const id = String(ev.id ?? "");
    if (!/^\d+$/.test(id) || ids.has(id) || !Number.isFinite(Date.parse(date))) throw Error("Invalid or duplicate Sprint fixture");
    const on = easternDate.format(new Date(date));
    if (on < SPRINT.start || on > SPRINT.end || match?.competitors?.length !== 2) throw Error("Sprint fixture outside its verified scope");
    const home = code(match.competitors.find(c => c.homeAway === "home")?.team);
    const away = code(match.competitors.find(c => c.homeAway === "away")?.team);
    const h = clubs.get(home), a = clubs.get(away), pair = [home,away].sort().join("/");
    if (!h || !a || h === a || h.conf !== a.conf || pairs.has(pair)) throw Error("Unexpected Sprint club or repeat opponent");
    h.home++; a.away++; pairs.add(pair); ids.add(id); fixtures.push({ id, date, home, away });
  }
  if (clubs.size !== 30 || fixtures.length !== scope.announcedFixtures ||
      [...clubs.values()].some(t => t.home !== 7 || t.away !== 7)) throw Error("Expected all 210 Sprint fixtures, seven home and seven away for every club");
  return fixtures.sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

async function main() {
  const { MLS_TEAMS } = await import("../src/data/teams.mjs");
  const url = "https://site.api.espn.com/apis/site/v2/sports/soccer/usa.1/scoreboard?dates=" + SPRINT.scheduleProviders.espn.scoreDates + "&limit=1000";
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw Error("Sprint scoreboard HTTP " + res.status);
  const fixtures = sprintFixtures(await res.json(), MLS_TEAMS);
  fs.writeFileSync("public/data/sprint-schedule.json", JSON.stringify({
    season: SPRINT.id, expectedClubCount: MLS_TEAMS.length, fixtures, sourceUrl: SPRINT.sourceUrl,
  }) + "\n");
  console.log("Verified and wrote " + fixtures.length + " announced Sprint regular-season fixtures.");
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
module.exports = { sprintFixtures };
