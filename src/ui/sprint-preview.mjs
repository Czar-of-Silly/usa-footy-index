export function sprintFixtures(schedule) {
  if (schedule?.season !== "2027-sprint" || !Array.isArray(schedule.fixtures)) return [];
  return schedule.fixtures
    .filter(f => f?.id && typeof f.home === "string" && typeof f.away === "string" && f.home !== f.away && Number.isFinite(Date.parse(f.date)))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

export function fixturesForClub(fixtures, abbr) {
  return fixtures.filter(f => f.home === abbr || f.away === abbr);
}
