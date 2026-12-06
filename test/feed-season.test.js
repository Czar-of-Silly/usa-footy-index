const { test } = require("node:test");
const assert = require("node:assert/strict");
const { requireFeedSeason, dateInSeason, isOptaSeasonRow, validateOptaCache, espnEventInSeason, espnRegularScoreboard, espnStandingsGroups, espnStandingScope, espnScheduleEventInSeason } = require("../src/data/feed-season");

test("the season catalogue, not the January clock, controls fetches and publication", () => {
  const s = requireFeedSeason();
  assert.equal(s.id, 2026);
  assert.equal(s.providers.espn.scoreDates, "2026");
  assert.equal(s.providers.asa.seasonName, 2026);
  assert.equal(dateInSeason("2026-12-31T23:59:59.999Z", s), true);
  assert.equal(dateInSeason("2027-01-01T04:59:59.999Z", s), true);
  assert.equal(dateInSeason("2027-01-01T05:00:00Z", s), false);
  for (const key of ["2027-sprint", "2027-28", "2028-29"]) assert.throws(() => requireFeedSeason(key), /no fully verified/);
});

test("ESPN fixture scope checks the exact provider phase, ET date and standings season", () => {
  const s = requireFeedSeason();
  const event = { id:"1",season:{year:2026,slug:"regular-season",type:13846}, date:"2026-12-10T22:00Z" };
  assert.equal(espnEventInSeason(event, s), true);
  assert.equal(espnEventInSeason({...event,season:{...event.season,year:2027}}, s), false);
  assert.equal(espnEventInSeason({...event,date:"2027-02-20T22:00Z"}, s), false);
  const cup = {...event,season:{year:2026,slug:"eastern-conference-playoffs---round-one",type:13842}};
  assert.equal(espnEventInSeason(cup,s),false);
  assert.equal(espnScheduleEventInSeason(cup,s),true);
  const standings = { season:{year:2026,displayName:"2026 MLS"}, children:[{standings:{season:2026,seasonType:1,entries:[]}}] };
  assert.equal(espnStandingsGroups(standings, s), standings.children);
  assert.throws(() => espnStandingsGroups({...standings,children:[{standings:{season:2027,seasonType:1,entries:[]}}]}, s), /do not match/);
});

test("synthetic Sprint scope picks only the verified subtype in a shared provider calendar", () => {
  const s={start:"2027-02-19",end:"2027-05-08",providers:{espn:{year:2027,slug:"sprint-season",seasonType:14628}}};
  const last = { id:"1",season:{year:2027,slug:"sprint-season",type:14628},date:"2027-05-09T03:30Z" };
  const other = {...last,id:"2",season:{year:2027,slug:"regular-season",type:1},date:"2027-07-25T02:00Z"};
  assert.deepEqual(espnRegularScoreboard([{events:[last,other]}],s,1000).events,[last]);
  assert.throws(() => espnRegularScoreboard([{events:[other]}],s,1000),/No ESPN fixtures/);
  assert.throws(() => espnRegularScoreboard([{events:[{...last,date:"2027-05-09T04:01Z"}]}],s,1000),/Out-of-scope/);
  assert.throws(() => espnRegularScoreboard([{events:[last]},{events:[{...last,date:"2027-05-09T03:45Z"}]}],s,1000),/Conflicting ESPN/);
});

test("future single-table parser keeps only explicit rank and catalog-confirmed divisions", () => {
  const s={id:"2027-28",table:"single-table",providers:{espn:{year:2027,standingsType:9,standingsLabel:"2027–28 MLS"}}};
  const entry={ stats:[{ name:"rank",value:6 }] };
  const top={season:{year:2027,displayName:"2027–28 MLS"},standings:{season:2027,seasonType:9,entries:[entry]}};
  assert.equal(espnStandingsGroups(top,s)[0].standings, top.standings);
  assert.deepEqual(espnStandingScope(s,{},entry,"MTL"),{leagueRank:6,division:"Northeast"});
  assert.deepEqual(espnStandingScope({...s,id:"2028-29"},{},{},"MTL"),{});
  assert.throws(() => espnStandingsGroups({...top,standings:{...top.standings,season:2028}},s),/do not match/);
  assert.throws(() => espnStandingsGroups({...top,season:{...top.season,displayName:"2027 MLS Sprint"}},s),/do not match/);
});

test("Opta cache cannot be relabeled from a different provider season", () => {
  const s = requireFeedSeason();
  const meta = { competition_id:"MLS-COM-000001",season_id:"MLS-SEA-0001KA",season:2026 };
  const row = { ...meta, player_id:"one" };
  const cache = { meta, players:{one:row}, scoringStints:{one:[row]} };
  assert.equal(isOptaSeasonRow(row, s), true);
  assert.equal(validateOptaCache(cache, s), cache);
  assert.throws(() => validateOptaCache({...cache,meta:{...meta,site_season:"2027-sprint"}},s), /does not match/);
  assert.throws(() => validateOptaCache({...cache,players:{one:{...row,season:2027}}},s), /does not match/);
  assert.throws(() => validateOptaCache({...cache,scoringStints:{one:[{...row,season_id:"MLS-SEA-0002KB"}]}},s), /does not match/);
});
