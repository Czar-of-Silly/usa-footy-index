const { test } = require("node:test");
const assert = require("node:assert/strict");
const { matchEspnPlayers, matchLogCoverage, espnMissingPinnedProfiles, correctEspnAppearance } = require("../src/data/espn-match-identity");
const mls = (name, sportecId, team, dateOfBirth) => ({ name, team, _mls: { sportecId, dateOfBirth } });
const espn = (name, espnId, team, dateOfBirth) => ({ name, espnId, team, dateOfBirth });

test("a verified nickname resolves only the matching ESPN ID, club, name and DOB", () => {
  const messi = mls("Leo Messi", "MLS-OBJ-000396", "MIA", "1987-06-24");
  const verified = espn("Lionel Messi", "45843", "MIA", "1987-06-24T07:00Z");
  assert.equal(matchEspnPlayers([messi], [verified, espn("Leo Messi", "fake", "MIA")]).get(messi), "45843");
  for (const altered of [
    { ...verified, espnId: "someone-else" }, { ...verified, name: "Lionel Another" },
    { ...verified, team: "LA" }, { ...verified, dateOfBirth: "1987-06-25" },
  ]) assert.equal(matchEspnPlayers([messi], [altered]).size, 0);
});

test("full-name spelling changes require DOB and preserve shared-name disambiguation", () => {
  const a = mls("Marco Pašalić", "s1", "ORL", "2000-09-14"), b = mls("Marco Pašalić", "s2", "ORL", "2000-09-15");
  const source = espn("Marco Pasalic", "id", "ORL", "2000-09-14");
  assert.equal(matchEspnPlayers([a, b], [source, { ...source, dateOfBirth: undefined }]).get(a), "id");
  assert.equal(matchEspnPlayers([a, b], [source]).has(b), false);
  assert.equal(matchEspnPlayers([a], [{ ...source, dateOfBirth: null }]).size, 0);
});

test("does not assign an ambiguous ESPN identity to two different MLS players", () => {
  const a = mls("Tiago", "s1", "ORL", "2005-04-08"), b = mls("Tiago", "s2", "ORL", "2005-04-23");
  const source = espn("Tiago", "one", "ORL", "2005-04-08");
  assert.equal(matchEspnPlayers([a,b], [source]).get(a), "one");
  assert.equal(matchEspnPlayers([a,b], [{...source,dateOfBirth:null}]).size, 0);
  assert.equal(matchEspnPlayers([a], [source,{...source,espnId:"two"}]).size, 0);
  assert.equal(matchEspnPlayers([a,{...a,_mls:{...a._mls,sportecId:"other"}}], [source]).size, 0);
  assert.equal(matchEspnPlayers([a], [{...source,team:"DAL"}]).size, 0);
});

test("reports per-player coverage without claiming unknown or missing logs are complete", () => {
  assert.deepEqual(matchLogCoverage(31,31), { observed:31,expected:31,status:"complete" });
  assert.deepEqual(matchLogCoverage(0,31), { observed:0,expected:31,status:"missing" });
  assert.deepEqual(matchLogCoverage(4,31), { observed:4,expected:31,status:"partial" });
  assert.deepEqual(matchLogCoverage(0,null), { observed:0,expected:null,status:"unknown" });
  assert.deepEqual(matchLogCoverage(32,31), { observed:32,expected:31,status:"unknown" });
});


test("a boxscore-only pinned identity requires verified profile DOB before assignment", () => {
  const guilherme = mls("Guilherme", "MLS-OBJ-000CI0", "HOU", "1995-04-13");
  const source = espn("Guilherme Augusto", "233578", "HOU");
  assert.equal(matchEspnPlayers([guilherme], [source]).size, 0);
  assert.deepEqual(espnMissingPinnedProfiles([guilherme], [], [source]), [
    { name:"Guilherme Augusto",espnId:"233578",team:"HOU" },
  ]);
  assert.deepEqual(espnMissingPinnedProfiles([guilherme], [], [{ ...source, team:"SKC" }]), []);
  const profile = { ...source, dateOfBirth:"1995-04-13T07:00Z" };
  assert.deepEqual(espnMissingPinnedProfiles([guilherme], [profile], [source]), []);
  assert.equal(matchEspnPlayers([guilherme], [source, profile]).get(guilherme), "233578");
});


test("verified ESPN birth-date exceptions cannot leak to namesakes or another shirt", () => {
  const smith = mls("Kyle Smith", "MLS-OBJ-0000HO", "CIN", "1992-01-09");
  smith._mls.jerseyNumber = "24";
  const source = { ...espn("Kyle Smith", "236641", "CIN", "2004-06-07"), jersey:"24" };
  assert.equal(matchEspnPlayers([smith], [source]).get(smith), "236641");
  for (const altered of [
    { ...source, jersey:"25" }, { ...source, espnId:"someone-else" },
    { ...source, team:"DAL" }, { ...source, dateOfBirth:"2004-06-06" },
  ]) assert.equal(matchEspnPlayers([smith], [altered]).size, 0);
  assert.equal(matchEspnPlayers([smith], [source, { ...source, espnId:"namesake" }]).size, 0);
});

test("a transfer log requires both the pinned former club and a verified same-season stint", () => {
  const aviles = mls("Tomás Avilés", "MLS-OBJ-0003DV", "MIA", "2004-02-03");
  const box = espn("Tomás Avilés", "358595", "MTL");
  const profile = { ...box, dateOfBirth: "2004-02-03T08:00Z" };
  assert.deepEqual(espnMissingPinnedProfiles([aviles], [], [box]), []);
  assert.equal(matchEspnPlayers([aviles], [profile]).size, 0);
  aviles.verifiedSeasonTeams = ["MTL", "COL"];
  assert.equal(espnMissingPinnedProfiles([aviles], [], [box])[0].espnId, "358595");
  assert.equal(matchEspnPlayers([aviles], [profile]).get(aviles), "358595");
  assert.equal(matchEspnPlayers([aviles], [{ ...profile, team:"COL" }]).size, 0);
  assert.equal(matchEspnPlayers([aviles], [{ ...profile, dateOfBirth:"2004-03-02" }]).size, 0);
});

test("Moisés Mosquera's conflicting ESPN DOB does not erase the verified SKC player", () => {
  const player = mls("Moisés Mosquera", "MLS-OBJ-0007NJ", "SKC", "2001-04-24");
  player._mls.jerseyNumber = "3";
  const source = { ...espn("Moisés Mosquera","307520","SKC","2001-05-24"), jersey:"3" };
  assert.equal(matchEspnPlayers([player], [source]).get(player), "307520");
  assert.equal(matchEspnPlayers([player], [{...source,jersey:"34"}]).size, 0);
});


test("Portland warmup swap restores Gillingham's appearance without borrowing either ESPN player's stats", () => {
  const row = (id, appeared, saves) => ({
    athlete: { id, displayName: id === "65434" ? "Jonathan Bond" : "Blake Gillingham" },
    starter: Boolean(appeared), stats: [{ name:"appearances", value:appeared }, { name:"saves", value:saves }],
  });
  const bond = row("65434", 1, 4), gillingham = row("331136", 0, 0), teammate = row("1234", 1, 0);
  const home = { team:{ abbreviation:"POR" }, homeAway:"home", roster:[] };
  const away = { team:{ abbreviation:"HOU" }, homeAway:"away", roster:[bond,gillingham,teammate] };
  const fixture = {
    header:{id:"761933",competitions:[{id:"761933",date:"2026-11-02T02:45Z",competitors:[
      {team:{id:"9723"},homeAway:"home",score:"3"},{team:{id:"6077"},homeAway:"away",score:"1"},
    ]}]},
    rosters:[home,away],
  };
  const fixed = correctEspnAppearance("761933",fixture);
  assert.strictEqual(fixed.header,fixture.header);
  assert.strictEqual(fixed.rosters[0],home);
  assert.strictEqual(fixed.rosters[1].roster[1],teammate);
  assert.deepEqual(fixed.rosters[1].roster[0],{
    athlete:gillingham.athlete,starter:true,correctedFixtureAppearance:true,stats:[{name:"appearances",value:1}],
  });
  assert.deepEqual(fixture.rosters[1].roster,[bond,gillingham,teammate]);
  assert.strictEqual(correctEspnAppearance("761934",fixture),fixture);
  const otherClub = {...fixture,rosters:[home,{...away,team:{abbreviation:"DAL"}}]};
  assert.strictEqual(correctEspnAppearance("761933",otherClub),otherClub);
  const espnAlreadyFixed = {...fixture,rosters:[home,{...away,roster:[row("65434",0,0),row("331136",1,3)]}]};
  assert.strictEqual(correctEspnAppearance("761933",espnAlreadyFixed),espnAlreadyFixed);
});
