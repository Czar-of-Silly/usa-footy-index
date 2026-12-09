#!/usr/bin/env node
/**
 * USA Footy Index — Data Fetcher v4 (FINAL)
 * ESPN + American Soccer Analysis + Sofascore
 * 100% REAL DATA — zero estimates
 */
const fs = require("fs");
const path = require("path");
const { currentScoring, retainMissingPlayers, uniqueRosterPlayers } = require("./src/data/current-scoring.js");
const { verifiedHistoricalSalaryIds } = require("./src/data/salary-identity.js");
const { espnFixtureIndex, collectMlsMatchLogs, mergedMatchLog } = require("./src/data/mls-match-log.js");
const { clubSeasonStats } = require("./src/data/club-season.js");
const { verifiedSeasonMinutes, reconcileMatchGoals } = require("./src/data/match-evidence.js");
const { currentShots } = require("./src/data/current-shots.js");
const { currentDiscipline, verifiedSeasonStints } = require("./src/data/current-discipline.js");
const { matchEspnPlayers, matchLogCoverage, espnMissingPinnedProfiles, correctEspnAppearance } = require("./src/data/espn-match-identity.js");
const { seasonDefense } = require("./src/data/espn-season-defense.js");
const { seasonOptaRow, optaGradeFields } = require("./src/data/opta-season-stats.js");
const { optaSeasonDisplay, rosterLeagueAge } = require("./src/data/display-coverage.js");
const { currentAdvancedCounts } = require("./src/data/advanced-counts.js");
const { regularSeasonTeamForm } = require("./src/data/team-form.js");
const { assertAsaCoverage, assertPreservedResults, assertResultsAndForm, advancedCoverageFloors } = require("./src/data/refresh-integrity.js");
const { regularSeasonResultsFromScoreboard } = require("./src/data/regular-season-results.js");
const { espnPoundsToKg, indexRosterWeights, publishedRosterWeight } = require("./src/data/roster-weight.js");
const { espnInchesToCm, indexRosterHeights, publishedRosterHeight } = require("./src/data/roster-height.js");

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer/usa.1";
const ESPN_V2 = "https://site.api.espn.com/apis/v2/sports/soccer/usa.1";
const ESPN_WEB = "https://site.web.api.espn.com/apis/site/v2/sports/soccer/usa.1";
const ASA = "https://app.americansocceranalysis.com/api/v1/mls";

const { requireFeedSeason, dateInSeason, seasonLocalDay, validateOptaCache, espnEventInSeason, espnScoreDates, espnRegularScoreboard, espnStandingsGroups, espnStandingScope } = require("./src/data/feed-season.js");
const SEASON = requireFeedSeason();
const { espn: espnSeason, opta: optaSeason, asa: asaSeason } = SEASON.providers;
const asaStage = new URLSearchParams({ stage_name: asaSeason.stageName || "Regular Season" }).toString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Reliability: every ESPN and ASA request goes through this. It used to be a bare fetch with no
// timeout and no retry, so one hung socket consumed the whole 20-minute step budget and failed the
// scheduled run. 30s per attempt, 3 attempts, 1s then 3s backoff; retries only on network failure,
// timeout, 429 and 5xx. An ordinary 4xx fails immediately — asking again would not change it.
// A real outage still exhausts the attempts and throws, so the data-quality gates below still fire.
const { completedEspnRegularSeasonGames, espnBoxscoreHealth, hasEspnAppearance, hasEspnPlayerStats, measureEspnBoxscores } = require("./src/data/source-health.js");
const { createGet, collectPaged } = require("./src/data/http.js");
const get = createGet({ labelOf: (u) => u.indexOf("americansocceranalysis") >= 0 ? "ASA " + (u.split("/api/v1/mls/")[1] || "").split("?")[0] : (u.indexOf("espn") >= 0 ? "ESPN" : "other") });
const TEAM_MAP = {"ATL":"ATL","ATX":"ATX","CLT":"CLT","CHI":"CHI","CIN":"CIN","CLB":"CLB","COL":"COL","DAL":"DAL","DC":"DC","HOU":"HOU","MIA":"MIA","LA":"LA","LAFC":"LAFC","MIN":"MIN","MTL":"MTL","NSH":"NSH","NE":"NE","RBNY":"RBNY","NYC":"NYC","NYCFC":"NYC","ORL":"ORL","PHI":"PHI","POR":"POR","RSL":"RSL","SJ":"SJ","SEA":"SEA","SKC":"SKC","STL":"STL","TOR":"TOR","VAN":"VAN","SD":"SD","SJE":"SJ","NYRB":"RBNY","ATLUTD":"ATL","LAG":"LA","NER":"NE","NSC":"NSH","FCC":"CIN","STLC":"STL","SDFC":"SD"};
const POS_MAP = {"G":"GK","GK":"GK","Goalkeeper":"GK","D":"Defender","DF":"Defender","Defender":"Defender","M":"Midfielder","MF":"Midfielder","Midfielder":"Midfielder","F":"Forward","FW":"Forward","Forward":"Forward"};
function norm(a){return TEAM_MAP[a?.toUpperCase()]||TEAM_MAP[a]||(a||"").toUpperCase().slice(0,4);}

function asaFields(xg = {}, ga = {}, pass = {}) {
  const rounded = n => Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
  return {
    xg:rounded(xg.xg), xa:rounded(xg.xa), kp:Number.isFinite(xg.kp) ? xg.kp : null,
    pp:pass.pp || 0, xpp:pass.xpp || 0,
    asaPassPct:pass.obs ? pass.pp : null, asaXPassPct:pass.exp ? pass.xpp : null,
    passAboveExp:pass.poe ?? null,
    gs:rounded(ga.shooting),gp:rounded(ga.passing),gdr:rounded(ga.dribbling),
    gdf:rounded(ga.interrupting),gi:rounded(ga.receiving),totalGA:rounded(ga.total),
  };
}

async function main() {
  console.log("\n  USA Footy Index — Data Fetcher v4");
  console.log("  ESPN + ASA + MLS Official (Opta) — ALL REAL DATA");
  console.log("  ═══════════════════════════════════════\n");
  const output = { generated: new Date().toISOString(), season: SEASON.id, ratingMethod:"verified-coverage-v1", shotEvidenceVersion:1, players: [], standings: [], matches: [], dataSources: [] };

  // ═══════════════════════════════════════════════════════════════════════
  // SOURCE 1: ESPN
  // ═══════════════════════════════════════════════════════════════════════
  output.dataSources.push("ESPN");

  console.log("  [ESPN] Standings...");
  const teamInfo = {};
  try {
    const d = await get(`${ESPN_V2}/standings?season=${espnSeason.standingsSeason}&seasontype=${espnSeason.standingsType}`);
    for (const group of espnStandingsGroups(d, SEASON)) for (const e of group.standings.entries) {
      const t=e?.team||{},s={};(e?.stats||[]).forEach(x=>{s[x.name]=x.value;});
      const a=norm(t.abbreviation);if(!a)continue;
      const scope = espnStandingScope(SEASON, group, e, a);
      teamInfo[a]={id:t.id,name:t.displayName||t.name,...scope,logo:t.logos?.[0]?.href||null};
      output.standings.push({team:a,name:teamInfo[a].name,...scope,w:Math.round(s.wins||0),d:Math.round(s.ties||0),l:Math.round(s.losses||0),pts:Math.round(s.points||0),gf:Math.round(s.pointsFor||0),ga:Math.round(s.pointsAgainst||0),logo:teamInfo[a].logo});
    }
    console.log(`          ✅ ${output.standings.length} teams`);
  } catch(e){console.error("          ❌",e.message);}
  if(Object.keys(teamInfo).length<30){try{const d=await get(`${ESPN}/teams`);for(const e of(d?.sports?.[0]?.leagues?.[0]?.teams||[])){const t=e?.team;if(!t)continue;const a=norm(t.abbreviation);if(!Object.hasOwn(TEAM_MAP,t.abbreviation)||!a||teamInfo[a])continue;teamInfo[a]={id:t.id,name:t.displayName||t.name,conf:"Unknown",logo:t.logos?.[0]?.href||null};}}catch{}}

  console.log("  [ESPN] Rosters...");
  const roster=[]; let rc=0;
  for(const[a,info]of Object.entries(teamInfo)){
    try{const d=await get(`${ESPN}/teams/${info.id}/roster`);const ath=d?.athletes||[];const flat=ath[0]?.items?ath.flatMap(g=>g.items||[]):ath;
    for(const p of flat){const pr=p?.position?.abbreviation||p?.position?.name||"M";let age=p.age||(p.dateOfBirth?Math.floor((Date.now()-new Date(p.dateOfBirth).getTime())/31557600000):null);
      const espnId = p.id || p.uid?.match(/(?:^|~)a:(\d+)(?:~|$)/)?.[1] || null;
      const hsUrl = p.headshot?.href || (espnId ? `https://a.espncdn.com/i/headshots/soccer/players/full/${espnId}.png` : null);
      roster.push({name:p.displayName||p.fullName||"Unknown",team:a,pos:POS_MAP[pr]||POS_MAP[pr?.charAt(0)]||"Midfielder",age,headshot:hsUrl,espnId,fullName:p.fullName,dateOfBirth:p.dateOfBirth,jersey:p.jersey,ht:espnInchesToCm(p.height),wt:espnPoundsToKg(p.weight)});rc++;}
    await sleep(120);}catch{}
  }
  console.log(`          ✅ ${rc} players`);

  console.log("  [ESPN] Boxscores...");
  const espn=Object.create(null), espnDirectory=new Map(); let gameIds=[];
  let scoreboardFailures=0, scopeFailure=null, clubForm=null, regularSeasonResults=null, fixtures=new Map();
  // ESPN rejects YYYYMMDD-YYYYMMDD ranges for this league. Its year query
  // yields the season once; keep the same regular-season scope as ASA and MLS.
  const seasonLimit=1000;
  try {
    const leagueClubIds=new Set(Object.values(teamInfo).filter(t=>t.id).map(t=>String(t.id)));
    if(leagueClubIds.size!==30)throw new Error("Incomplete ESPN MLS club list; cannot verify regular-season games");
    const payloads = await Promise.all(espnScoreDates(espnSeason).map(dates => get(`${ESPN}/scoreboard?dates=${encodeURIComponent(dates)}&limit=${seasonLimit}`)));
    let board;
    try { board = espnRegularScoreboard(payloads, SEASON, seasonLimit); }
    catch (e) { scopeFailure = e; throw scopeFailure; }
    gameIds=completedEspnRegularSeasonGames(board, espnSeason.year, seasonLimit * payloads.length, leagueClubIds, espnSeason.slug);
    fixtures=espnFixtureIndex(board.events,new Set(gameIds.map(String)),norm);
    if (gameIds.length > SEASON.regularSeasonMatches * leagueClubIds.size / 2) {
      scopeFailure = new Error("ESPN schedule exceeds configured regular-season match count");
      throw scopeFailure;
    }
    try { clubForm = regularSeasonTeamForm(board, gameIds, teamInfo, output.standings, SEASON.id); }
    catch (e) { console.warn(`          ⚠️ No verified club form: ${e.message}`); }
    regularSeasonResults = regularSeasonResultsFromScoreboard(board, gameIds, teamInfo, output.standings, SEASON.id);
    if (gameIds.length && !regularSeasonResults) console.warn("          ⚠️ Regular-season results do not reconcile with standings; preserving the previous ledger");
  } catch (e) {
    if (scopeFailure) throw scopeFailure;
    scoreboardFailures++;
    gameIds=[];
    console.warn(`          ⚠️ ${e.message}`);
  }
  if (!regularSeasonResults || !clubForm) throw new Error("Results and form did not reconcile; preserving the last complete snapshot");
  regularSeasonResults.dataAsOf = output.generated;
  clubForm.dataAsOf = output.generated;
  const resultsFile = path.join(__dirname,"public","data","regular-season-results-" + SEASON.id + ".json");
  const priorResults = fs.existsSync(resultsFile) ? JSON.parse(fs.readFileSync(resultsFile,"utf8")) : null;
  assertPreservedResults(priorResults,regularSeasonResults,SEASON.id);
  assertResultsAndForm(output,regularSeasonResults,clubForm);
  console.log(`          Found ${gameIds.length} games`);
  let bd=0, completeBoxscores=0;
  // Keep request bursts small and leave time for ASA/Opta if ESPN slows down.
  // Aggregate resolved payloads in scoreboard order, independent of response order.
  const BOX_BATCH=4, boxDeadline=Date.now()+5*60*1000;
  for(let i=0;i<gameIds.length&&Date.now()<boxDeadline;i+=BOX_BATCH){
    const batch=await Promise.all(gameIds.slice(i,i+BOX_BATCH).map(gid=>get(`${ESPN_WEB}/summary?event=${gid}`).catch(()=>null)));
    for(const [batchIndex, summary] of batch.entries()){
    const eventId = gameIds[i + batchIndex];
    try{
    const d = correctEspnAppearance(eventId, summary);
    const c = d?.header?.competitions?.[0], eventDate = c?.date;
    const scopedBoxscore = String(d?.header?.id) === String(eventId) && String(c?.id) === String(eventId) && dateInSeason(eventDate, SEASON);
    if(scopedBoxscore && Array.isArray(d?.rosters))for(const tr of d.rosters)for(const e of(Array.isArray(tr?.roster)?tr.roster:[])){
      if(!hasEspnAppearance(e))continue;
      const athlete=e.athlete, id=athlete.id && String(athlete.id);
      if(!id)continue;
      const team=norm(tr.team?.abbreviation);
      const name=athlete.displayName;
      espnDirectory.set(JSON.stringify([id, team, name]), {
        espnId:id, team, name, fullName:athlete.fullName, dateOfBirth:athlete.dateOfBirth,
      });
      if(!espn[id])espn[id]={games:0,matchLog:[],seen:new Set()};
      const stats=espn[id];
      if(stats.seen.has(eventId))continue;
      const values=Object.fromEntries(e.stats.map(s=>[s.name,Number.isInteger(s.value)&&s.value>=0?s.value:null]));
      const eventValue=k=>values[k]??null;
      const score=side=>{
        const raw=c.competitors?.find(q=>q.homeAway===side)?.score;
        return (typeof raw==="number"&&Number.isInteger(raw)&&raw>=0)||(typeof raw==="string"&&/^\d+$/.test(raw))?Number(raw):null;
      };
      stats.seen.add(eventId);
      stats.games++;
      const opp=norm(d.rosters.find(x=>x!==tr)?.team?.abbreviation);
      stats.matchLog.push({eventId,date:eventDate,club:team,opp,ha:tr.homeAway==="home"?"H":"A",mins:null,source:"ESPN",
        g:eventValue("totalGoals"),a:eventValue("goalAssists"),sh:eventValue("totalShots"),sot:eventValue("shotsOnTarget"),
        fl:eventValue("foulsCommitted"),yc:eventValue("yellowCards"),rc:eventValue("redCards"),hs:score("home"),as:score("away")});
    }
    if(scopedBoxscore && d?.rosters?.length === 2 && d.rosters.every(tr=>hasEspnPlayerStats(tr?.roster)))completeBoxscores++;
    }catch{}bd++;if(bd%10===0)process.stdout.write(`          ${bd}/${gameIds.length}\r`);
    }
    await sleep(200);
  }
  if(bd<gameIds.length)console.warn(`          ⚠️ ESPN boxscore time budget reached after ${bd} of ${gameIds.length} requests`);
  output.sourceCoverage = { ...output.sourceCoverage, espnBoxscores: measureEspnBoxscores(gameIds.length, completeBoxscores, scoreboardFailures) };
  const espnHealth = espnBoxscoreHealth(output.sourceCoverage.espnBoxscores);
  console.log(`          ${espnHealth.status==="ok"?"✅":"⚠️"} ${Object.keys(espn).length} players; ${espnHealth.label}`);

  // ═══════════════════════════════════════════════════════════════════════
  // SOURCE 2: ASA (xG, xA, Goals Added, xPass)
  // ═══════════════════════════════════════════════════════════════════════
  output.dataSources.push("ASA");

  console.log("  [ASA]  Player directory (paginated)...");
  let asaDirectory=[];
  try{
    // ASA's offset skips N rows and returns everything after them rather than a fixed-size page, so
    // the old "advance by 1000 until a short page" walk made four requests to fetch 3,588 rows —
    // three of them re-downloading rows it already had. collectPaged tracks unique player_ids and
    // stops the moment a request adds none, which terminates correctly for that behaviour, for
    // ordinary pagination, and for whatever the provider does next.
    const dir = await collectPaged(get, (off) => off === 0 ? `${ASA}/players` : `${ASA}/players?offset=${off}`, (x) => x.player_id, { delayMs: 300 });
    asaDirectory=dir.rows;
    const batch = dir.requests;
    console.log(`          ✅ ${asaDirectory.length} players (${batch} request${batch===1?"":"s"}, stopped: ${dir.stop}${dir.duplicates?`, ${dir.duplicates} duplicate rows ignored`:""}${dir.totalMismatch?`, ⚠ ${dir.totalMismatch}`:""})`);
  }catch(e){console.error("          ❌",e.message);}
  const asaTeams={};
  try{const t=await get(`${ASA}/teams`);for(const x of t){const a=norm(x.team_abbreviation);if(a)asaTeams[x.team_id]=a;}console.log(`          ✅ ${Object.keys(asaTeams).length} teams`);}catch{}
  await sleep(500);

  console.log("  [ASA]  xGoals...");
  const asaXG=Object.create(null);
  try{
    // Same safe walk as the player directory: dedupe by player_id, stop on no forward progress.
    // The old "advance by 1000 until a short page" loop assumed fixed-size pages, which ASA does not
    // do — it returns every remaining row. That is harmless only while the endpoint stays under 1000
    // rows, and nothing guarantees it will.
    const page=await collectPaged(get,(off)=>`${ASA}/players/xgoals?season_name=${encodeURIComponent(asaSeason.seasonName)}&${asaStage}${off?`&offset=${off}`:""}`,(r)=>r.player_id,{delayMs:300});
    for(const p of page.rows){asaXG[p.player_id]={xg:p.xgoals,xa:p.xassists,shots:p.shots,sot:p.shots_on_target,goals:p.goals,assists:p.primary_assists,kp:p.key_passes,mins:p.minutes_played||0,pos:p.general_position||""};}
    console.log(`          ✅ ${Object.keys(asaXG).length} players (${page.requests} request${page.requests===1?"":"s"}, stopped: ${page.stop}${page.duplicates?`, ${page.duplicates} duplicate rows ignored`:""}${page.totalMismatch?`, ⚠ ${page.totalMismatch}`:""})`);
  }catch(e){console.error("          ❌",e.message);}
  await sleep(500);

  console.log("  [ASA]  Goals Added...");
  const asaGA=Object.create(null);
  try{
    const page=await collectPaged(get,(off)=>`${ASA}/players/goals-added?season_name=${encodeURIComponent(asaSeason.seasonName)}&${asaStage}${off?`&offset=${off}`:""}`,(r)=>r.player_id,{delayMs:300});
    for(const p of page.rows){
      const a=Object.fromEntries((p.data||[]).filter(row=>typeof row.action_type==="string"&&Number.isFinite(row.goals_added_raw))
        .map(row=>[row.action_type.toLowerCase(),row.goals_added_raw]));
      const values=["dribbling","fouling","interrupting","passing","receiving","shooting"].map(k=>a[k]);
      asaGA[p.player_id]={...a,total:values.every(Number.isFinite)?values.reduce((sum,x)=>sum+x,0):null};
    }
    console.log(`          ✅ ${Object.keys(asaGA).length} players (${page.requests} request${page.requests===1?"":"s"}, stopped: ${page.stop}${page.duplicates?`, ${page.duplicates} duplicate rows ignored`:""}${page.totalMismatch?`, ⚠ ${page.totalMismatch}`:""})`);
  }catch(e){console.error("          ❌",e.message);}
  await sleep(500);

  console.log("  [ASA]  xPass...");
  const asaPass=Object.create(null);
  try{
    const page=await collectPaged(get,(off)=>`${ASA}/players/xpass?season_name=${encodeURIComponent(asaSeason.seasonName)}&${asaStage}${off?`&offset=${off}`:""}`,(r)=>r.player_id,{delayMs:300});
    for(const p of page.rows){const n=p.player_id;asaPass[n]={pp:p.pass_completion_percentage?Math.round(p.pass_completion_percentage*1000)/10:0,xpp:p.xpass_completion_percentage?Math.round(p.xpass_completion_percentage*1000)/10:0,poe:Number.isFinite(p.passes_completed_over_expected)&&p.attempted_passes>0?Math.round(p.passes_completed_over_expected*100)/100:null,obs:Number.isFinite(p.pass_completion_percentage)&&p.attempted_passes>0,exp:Number.isFinite(p.xpass_completion_percentage)&&p.attempted_passes>0,att:p.attempted_passes||0};}
    console.log(`          ✅ ${Object.keys(asaPass).length} players (${page.requests} request${page.requests===1?"":"s"}, stopped: ${page.stop}${page.duplicates?`, ${page.duplicates} duplicate rows ignored`:""}${page.totalMismatch?`, ⚠ ${page.totalMismatch}`:""})`);
  }catch(e){console.error("          ❌",e.message);}

  // Official MLS Opta is loaded below; compensation is joined only from the dated MLSPA guide.
  output.dataSources.push("MLS Official (Opta)");

  // ═══ [MLS STATS] Official MLS (Opta) player stats — replaces Sofascore ════
  // Loaded from stats-cache.json (run `node fetch-mls-stats.js` first).
  // Keyed by sportecId, so the merge joins by ID, not fuzzy name matching.
  console.log("  [MLS Stats] Loading official Opta stats (stats-cache.json)...");
  let mlsStats = {}, mlsStatsCache = null;
  try {
    const statsPath = path.join(__dirname, "public", "data", "stats-cache.json");
    if (!fs.existsSync(statsPath)) throw new Error("stats-cache.json missing — run `node fetch-mls-stats.js` first.");
    const sc = validateOptaCache(JSON.parse(fs.readFileSync(statsPath, "utf8")), SEASON);
    mlsStatsCache = sc;
    if(sc.meta?.gradeStints!==1) throw new Error("Opta season-wide rating inputs are missing. Run fetch-mls-stats.js.");
    mlsStats = sc.players || {};
    const gkCount = Object.values(mlsStats).filter(p => p.goal_keeper).length;
    console.log(`          ✅ ${Object.keys(mlsStats).length} players (${gkCount} GK), keyed by sportecId`);
  } catch (e) {
    throw new Error("Could not load season-scoped Opta stats: " + e.message);
  }
  // Empty Sofascore stubs so any residual references resolve harmlessly.
  const sofaStats = {}, sofaValues = {}, sofaImages = {}, sofaPlayerIds = {};

  // ═══════════════════════════════════════════════════════════════════════
  // MERGE ALL THREE SOURCES
  // ═══════════════════════════════════════════════════════════════════════
  console.log("\n  [Merge] Building player objects...");

  // ─── SOURCE JOIN (Phase 6D) ───────────────────────────────────────────────
  // The previous find() fell back to surname + first initial and took the first hit. That is not an
  // identity, and it shipped: Cade Cowell's season landed on Chance Cowell's card, Neil Pierre's on
  // Nelson Pierre's, Santiago Rodríguez's on Sebastián Rodríguez's — three byte-identical stat lines
  // on the live site, each of which belongs to only one of the two players.
  //
  // A source row now reaches a roster player only on an exact, unique display name. No accent
  // folding (a differently spelled name may be a different person, and only the source can say), no
  // surname heuristics, and a name held by two source rows resolves to nothing. _claims then enforces
  // one source row per roster player across the whole run, so a row can never serve two players.
  // The 6D version of this compared claimants by DISPLAY NAME, so two roster players who share one
  // were treated as the same claimant and both received the row. That put the single ASA record
  // XVqKLXRaQ0 — its stats and its identity — on both "Tiago" entries, who are two distinct Opta
  // players. createFinder identifies a claimant by its sportecId and refuses a name held by more
  // than one roster row; see src/data/roster-join.js.
  const { createFinder, matchAsaPlayers } = require("./src/data/roster-join.js");
  // built AFTER mlsRoster is populated (below) — the duplicate-name counts are derived from it, and
  // constructing it here against an empty array would silently disable rule 2.
  let find;

  // ─── DATA PRESERVATION: load existing cache to fall back on if sources fail ───
  let existingPlayers = {};
  try {
    const existingPath = path.join(__dirname, "data", "mls-cache.json");
    if (fs.existsSync(existingPath)) {
      const existing = JSON.parse(fs.readFileSync(existingPath, "utf8"));
      // 6D.1: keyed by sportecId, not display name — a name shared by two roster players would
      // otherwise hand both of them the same previous-cache row (today: market value).
      for (const p of existing.players || []) { if (p.sportecId) existingPlayers["sportec:" + p.sportecId] = p; else if (p.n) existingPlayers["name:" + p.n] = p; }
      console.log(`\n  💾 Loaded ${Object.keys(existingPlayers).length} players from existing cache (for fallback)`);
    }
  } catch(e) { console.log(`  ⚠️  Could not load existing cache: ${e.message}`); }

  // ───────────────────────────────────────────────────────────────────────
  // [A.2 LAYER 1] Load MLS rosters as the authoritative roster source.
  // ESPN/ASA/Sofa become Layer 2 enrichment keyed off MLS-rostered players.
  // ───────────────────────────────────────────────────────────────────────
  let mlsRoster = [], optaClubs = new Map();
  try {
    const rostersPath = path.join(__dirname, "public", "data", "rosters-cache.json");
    if (!fs.existsSync(rostersPath)) {
      throw new Error("rosters-cache.json missing — run `node fetch-mls-rosters.js` first.");
    }
    const rc = JSON.parse(fs.readFileSync(rostersPath, "utf8"));
    output.clubSeasonStats = clubSeasonStats(mlsStatsCache, rc, SEASON.id, optaSeason.year);
    optaClubs = new Map(Object.entries(rc.teams).map(([id, club])=>[id,club.abbr]));
    mlsRoster = uniqueRosterPlayers(rc.players || []).map(p => ({
      // Shape compatible with the old ESPN-sourced roster items:
      name:    p.displayName || ((p.firstName || "") + " " + (p.lastName || "")).trim() || "Unknown",
      team:    p.clubAbbr,
      pos:     p.position || "Midfielder",
      age:     p.age || null,
      ht:      p.height || null,
      wt:      p.weight || null,
      headshot: p.headshot || null,
      verifiedSeasonTeams: verifiedSeasonStints(mlsStatsCache, optaSeason.year, p.sportecId)
        .map(stint=>optaClubs.get(stint.team_id)).filter(Boolean),
      // Full MLS record attached for enrichment fields:
      _mls:    p
    }));
    console.log(`  💾 Loaded ${mlsRoster.length} MLS-rostered players from rosters-cache.json (Layer 1)`);
    find = createFinder(mlsRoster, { nameOf: r => r && r.name, log: m => console.warn(m) });/*6D.1*/
    const _dupNames = Object.entries(find.counts).filter(([, c]) => c > 1);
    if (_dupNames.length) console.log(`  [JOIN] ${_dupNames.length} display name(s) shared by more than one roster player: ${_dupNames.map(([k, c]) => `"${k}" x${c}`).join(", ")} — these get no name-matched source data`);
  } catch (e) {
    console.error(`  ✗ FATAL: ${e.message}`);
    process.exit(1);
  }


  // Include last-known departed identities when checking that an ESPN athlete
  // never maps to two MLS players. Apply retention only for the current year.
  let retained = [], priorRows = [];
  try {
    const prevPath = path.join(__dirname, "public", "data", "mls-cache.json");
    if (fs.existsSync(prevPath)) {
      const prev = JSON.parse(fs.readFileSync(prevPath, "utf8"));
      if (Array.isArray(prev?.players) && prev.season === output.season) {
        priorRows=prev.players;
        const currentKeys = mlsRoster.map(p => ({ n:p.name, sportecId:p._mls.sportecId }));
        let acceptedGuide = null;
        try {
          acceptedGuide = JSON.parse(fs.readFileSync(path.join(path.dirname(prevPath), "salary-cache.json"), "utf8"));
        } catch (e) {
          console.warn("  [RETAIN] No readable accepted salary guide for zero-minute retention: " + e.message);
        }
        const historicalSalaryIds = verifiedHistoricalSalaryIds(prev, acceptedGuide, output.season);
        retained = retainMissingPlayers(currentKeys, prev.players, historicalSalaryIds);
      }
    }
  } catch (e) { throw new Error("Cannot verify the prior snapshot: " + e.message); }
  const retainedRoster=retained.map(p=>({name:p.n,team:p.t,_mls:{sportecId:p.sportecId}}));
  const seasonIds = [...new Set([...mlsRoster.map(r=>r._mls.sportecId),...retained.map(r=>r.sportecId)].filter(Boolean))]
    .filter(id=>verifiedSeasonStints(mlsStatsCache,optaSeason.year,id).some(row=>row.matches_played>0||row.normalized_player_minutes>0));
  const previousLogs=new Map();
  for(const p of priorRows){
    const rows=Array.isArray(p.matchLog)?p.matchLog.filter(r=>r.source==="MLS"&&r.matchId&&fixtures.get(`${Date.parse(r.date)}|${r.club}`)?.eventId===r.eventId):[];
    if(rows.length)previousLogs.set(p.sportecId,rows);
  }
  const toFetch=seasonIds.filter(id=>{
    const {appearances}=currentDiscipline(mlsStatsCache,optaSeason.year,id);
    const scoring=currentScoring(mlsStatsCache,optaSeason.year,id);
    const log=previousLogs.get(id)||[];
    return log.length!==appearances || (scoring.g!==null && log.reduce((s,r)=>s+(r.g??0),0)!==scoring.g);
  });
  const officialWork=collectMlsMatchLogs(createGet({attemptTimeoutMs:8000,maxAttempts:2,log:()=>{}}),
    toFetch, SEASON, optaClubs, fixtures,{deadline:Date.now()+120000,progress:(done,total)=>console.log(`  [MLS logs] ${done}/${total}`)});
  const espnAppearances = [...espnDirectory.values()];
  const espnProfiles = await Promise.all(espnMissingPinnedProfiles(mlsRoster, roster, espnAppearances).map(async pin => {
    try {
      const p=await get(`https://sports.core.api.espn.com/v2/sports/soccer/leagues/usa.1/athletes/${pin.espnId}`);
      if(String(p?.id)===pin.espnId && p.displayName===pin.name) return { ...pin,dateOfBirth:p.dateOfBirth };
    } catch (e) { console.warn(`  [ESPN] supplemental profile unavailable for ${pin.name}: ${e.message}`); }
    return null;
  }));
  const espnMatches=matchEspnPlayers([...mlsRoster,...retainedRoster],[...roster,...espnAppearances,...espnProfiles.filter(Boolean)]);
  const espnWeights = indexRosterWeights(roster);
  const espnHeights = indexRosterHeights(roster);
  console.log(`  [ESPN] Matched ${espnMatches.size}/${mlsRoster.length+retainedRoster.length} player rows to unique athlete IDs`);
  let espnDef = Object.create(null);
  try {
    espnDef = await seasonDefense(createGet({attemptTimeoutMs:10000,maxAttempts:2}),espnSeason,espnMatches.values(),{
      progress:(done,total)=>process.stdout.write("          ESPN defense "+done+"/"+total+"\r")
    });
    console.log("          Verified defensive records: "+Object.keys(espnDef).length);
  } catch(e) { console.warn("          ESPN defense unavailable: "+e.message); }
  const defenseEligible=[...new Set(espnMatches.values())].filter(id=>(espn[id]?.games||0)>0);
  const verifiedDefense=defenseEligible.filter(id=>Object.values(espnDef[id]||{}).some(Number.isFinite)).length;
  if(defenseEligible.length>=50&&verifiedDefense/defenseEligible.length<.85)
    throw new Error(`Defensive source coverage dropped to ${verifiedDefense}/${defenseEligible.length}; preserve the last verified snapshot.`);
  output.sourceCoverage={...output.sourceCoverage,espnDefense:{verified:verifiedDefense,eligible:defenseEligible.length}};
  const official=await officialWork;
  const verifiedLog = (id,stats,appearances) => {
    const records=mergedMatchLog(previousLogs.get(id),[]);
    const newer=official.get(id)||[];
    const byEvent=new Map([...records,...newer].map(row=>[row.eventId,row]));
    const leagueRows=[...byEvent.values()];
    return mergedMatchLog(leagueRows,leagueRows.length>0&&leagueRows.length===appearances?[]:stats?.matchLog);
  };
  console.log(`  [MLS logs] ${official.size}/${toFetch.length} responses; reused ${seasonIds.length-toFetch.length} verified complete logs.`);
  const asaMatches = matchAsaPlayers(mlsRoster, asaDirectory);
  console.log(`  [ASA] Matched ${asaMatches.size}/${mlsRoster.length} roster rows to unique ASA identities`);
  let merged=0, partial=0, skipped=0, unavailable=0;
  for (const [rpIndex, rp] of mlsRoster.entries()) {         // [A.2] iterate MLS roster, not ESPN
    const espnId = espnMatches.get(rp);
    const e = espn[espnId] || {};
    const asaId = asaMatches.get(rp);
    const xg = asaXG[asaId] || {};
    const ga = asaGA[asaId] || {};
    const pass = asaPass[asaId] || {};
    const sofa = find(rp, rpIndex, sofaStats) || {};
    const _exKey = (rp._mls && rp._mls.sportecId) ? ("sportec:" + rp._mls.sportecId) : ("name:" + rp.name);/*6D.1*/
    const ex = existingPlayers[_exKey] || {};
    const sofaOK = !!sofa.tackles || !!sofa.interceptions || !!sofa.dribbles || !!sofa.aerialsWon;
    const sofaImg = typeof sofaImages !== 'undefined' ? (find(rp, rpIndex, sofaImages) || null) : null;
    const sofaId = typeof sofaPlayerIds !== 'undefined' ? (find(rp, rpIndex, sofaPlayerIds) || null) : null;

    // [MLS STATS] official Opta stats, joined by sportecId (no name matching)
    const sid = rp._mls && rp._mls.sportecId ? rp._mls.sportecId : null;
    const ms = seasonOptaRow(mlsStatsCache, optaSeason.year, sid) || {};
    const ed = espnDef[espnId] || {};   // scope and athlete ID are verified
    const hasMLS = !!(ms.normalized_player_minutes);
    const { fl, yc, rc, appearances } = currentDiscipline(mlsStatsCache, optaSeason.year, sid);
    const matchLog = verifiedLog(sid,e,appearances);

    const hasESPN = (e.games || 0) > 0;
    const hasASA = !!xg.mins;
    const minutes = verifiedSeasonMinutes(xg.mins, ms.normalized_player_minutes);
    const scoring = currentScoring(mlsStatsCache, optaSeason.year, sid, xg);

    // [A.2 LAYER 1] Every MLS-rostered player is included. Players with stats
    // are 'available' (graded, leaderboards-eligible). Players without stats
    // (SEI, recently signed, recovering, loaned out) get available:false and
    // empty stat fields, but remain in the cache as rosterable trade-machine
    // assets.
    const available = minutes.m > 0;

    const sources = [hasESPN && "ESPN", hasASA && "ASA", hasMLS && "MLS"].filter(Boolean);
    if (!available) unavailable++;
    else if (sources.length >= 2) merged++;
    else partial++;

    const _m = rp._mls || {};
    output.players.push({
      n: rp.name, t: rp.team, p: rp.pos, a: rp.age, ...publishedRosterHeight(rp.ht, espnId, espnHeights), rosterLeagueAge: rosterLeagueAge(_m.dateOfBirth,optaSeason.year), ...publishedRosterWeight(rp.wt, espnId, espnWeights),
      ...minutes, gradeCoverageVersion:1,optaClubCount:new Set((mlsStatsCache.scoringStints[sid]||[]).map(r=>r.team_id)).size,
      // [A.2 LAYER 1] MLS enrichment fields (authoritative source)
      available,                                     // bool: has stats AND mins ≥ 1
      isDP:           !!_m.isDP,
      isU22:          !!_m.isU22,
      isHomegrown:    !!_m.isHomegrown,
      isInternational:!!_m.isInternational,
      isLoanedOut:    !!_m.isLoanedOut,
      rosterCategory: _m.rosterCategory || null,
      country:        _m.countryOfBirth || null,
      footedness:     _m.footedness || null,
      jersey:         _m.jerseyNumber || null,
      sportecId:      _m.sportecId || null,
      optaId:         _m.optaId || null,
      // 6D: provider identity, carried on the row instead of being used as a lookup key and thrown
      // away. `ids.asa` is the only one stable across seasons — Opta and Sportec identify a player
      // within this season only. Unresolved identities have no ASA ID.
      ids: (function(){const o={};if(_m.optaId)o.opta=String(_m.optaId);if(_m.sportecId)o.sportec=String(_m.sportecId);if(asaId)o.asa=asaId;if(espnId)o.espn=espnId;return o;})(),
      identityNote: !asaId ? "no verified ASA identity" : !xg.mins ? "no ASA season xG data" : null,
      // ESPN
      matchLog,
      matchLogCoverage: matchLogCoverage(matchLog.length, appearances),
      matchGoalCoverage: reconcileMatchGoals(matchLog, scoring.g, appearances),
      ...scoring,
      ...currentShots(mlsStatsCache, optaSeason.year, sid, { matchLog, appearances, asa:xg, espnLog:e.matchLog }),
      fl, yc, rc,
      ...asaFields(xg, ga, pass),
      ...optaSeasonDisplay(mlsStatsCache,optaSeason.year,sid),
      // ── [MLS STATS] Official MLS (Opta), joined by sportecId ──
      tk: ed.tackles ?? null,
      tkw: ed.tacklesWon ?? null,
      blk: ed.blockedShots ?? null,
      intc: ed.interceptions ?? null,
      ...optaGradeFields(ms),
      ...currentAdvancedCounts(mlsStatsCache, optaSeason.year, sid),
      // Market value — no MLS equivalent; preserve last-known (salary is the live anchor)
      mv: 0,
      // Meta
      salary: 0,
      headshot: rp.headshot || sofaImg || null,
      _sofaId: sofaId || null,
      games: appearances ?? (e.games || 0),
      _src: sources.join("+"),
    });
  }

  // Matches — recent + upcoming
  console.log("  [ESPN] Schedule...");
  try{
    const now=new Date();
    const dates=[];
    // Get 2 weeks back and 4 weeks forward
    for(let d=-14;d<=28;d++){
      const dt=new Date(now);dt.setDate(dt.getDate()+d);
      if (dateInSeason(dt.toISOString(), SEASON)) dates.push(seasonLocalDay(dt.toISOString()).replace(/-/g,""));
    }
    const allMatches=[];
    const seen=new Set();
    for(let i=0;i<dates.length;i+=7){
      const chunk=dates.slice(i,i+7);
      for(const dt of chunk){
        try{
          const d=await get(`${ESPN}/scoreboard?dates=${dt}`);
          for(const ev of(d?.events||[])){
            if(!espnEventInSeason(ev, SEASON)||seen.has(ev.id))continue;seen.add(ev.id);
            const c=ev?.competitions?.[0]||{};const h=c?.competitors?.find(x=>x.homeAway==="home")||{};const a=c?.competitors?.find(x=>x.homeAway==="away")||{};
            allMatches.push({id:ev.id,date:ev.date,phase:"regular",status:c?.status?.type?.description,completed:c?.status?.type?.completed,home:norm(h?.team?.abbreviation),away:norm(a?.team?.abbreviation),homeScore:h?.score,awayScore:a?.score});
          }
        }catch{}
      }
      await sleep(300);
    }
    output.matches=allMatches.sort((a,b)=>(a.date||"").localeCompare(b.date||""));
    const completed=allMatches.filter(m=>m.completed).length;
    const upcoming=allMatches.filter(m=>!m.completed).length;
    console.log(`          ✅ ${allMatches.length} matches (${completed} played, ${upcoming} upcoming)`);
  }catch(e){console.error("          ❌",e.message);}

  // ═══ DOWNLOAD HEADSHOTS LOCALLY ═══════════════════════════════════════
  const hsDir = path.join(__dirname, "public", "headshots");
  if (!fs.existsSync(hsDir)) fs.mkdirSync(hsDir, { recursive: true });
  let hsDown = 0, hsSkip = 0, hsFail = 0;
  console.log(`\n  📸 Downloading headshots...`);
  for (const p of output.players) {
    if (!p.headshot) { hsSkip++; continue; }
    const slug = p.n.toLowerCase().replace(/[^a-z0-9]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    const localPath = path.join(hsDir, `${slug}.png`);
    const localUrl = `./headshots/${slug}.png`;
    if (fs.existsSync(localPath) && fs.statSync(localPath).size > 100) {
      p.localHeadshot = localUrl;
      hsSkip++;
      continue;
    }
    // Try primary URL, then fallback to alternate source
    const urls = [p.headshot];
    // If primary is ESPN, also try Sofascore and vice versa
    if (p.headshot.includes("espncdn") && p._sofaId) {
      urls.push(`https://api.sofascore.com/api/v1/player/${p._sofaId}/image`);
    }
    let downloaded = false;
    for (const url of urls) {
      try {
        const hdrs = url.includes("sofascore") 
          ? { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36", "Accept": "image/*", "Referer": "https://www.sofascore.com/" }
          : { "User-Agent": "Mozilla/5.0" };
        const res = await fetch(url, { headers: hdrs });
        if (res.ok) {
          const ct = res.headers.get("content-type") || "";
          const buf = Buffer.from(await res.arrayBuffer());
          // Accept any image over 100 bytes (some headshots are small)
          if (buf.length > 100 && (ct.includes("image") || buf[0] === 0x89 || buf[0] === 0xFF)) {
            fs.writeFileSync(localPath, buf);
            p.localHeadshot = localUrl;
            hsDown++;
            downloaded = true;
            break;
          }
        }
      } catch {}
    }
    if (!downloaded) hsFail++;
    if ((hsDown + hsFail) % 50 === 0) process.stdout.write(`          ${hsDown + hsFail + hsSkip}/${output.players.length}\r`);
    await sleep(40);
  }
  console.log(`          ✅ Headshots: ${hsDown} new · ${hsSkip} cached · ${hsFail} failed`);

  // ═══ WRITE ═════════════════════════════════════════════════════════════
  // ═══ [RETAIN] Departed-player retention ═══════════════════════
  // A player who vanishes from the roster feed stays in the cache so the
  // season record (leaders, races, history) keeps their stats. Two straight
  // missing runs are required before departed:true (feed blips happen).
  // A first miss is already excluded from current rosters via missingRuns.
  // Preserve verified club contributions and exact dated compensation records.
  for (const [index, player] of retained.entries()) {
    const current = currentScoring(mlsStatsCache, optaSeason.year, player.sportecId);
    const { fl, yc, rc, appearances } = currentDiscipline(mlsStatsCache, optaSeason.year, player.sportecId);
    const id = espnMatches.get(retainedRoster[index]);
    const matchLog = verifiedLog(player.sportecId,espn[id],appearances);
    const ids = { ...player.ids };
    if(id) ids.espn=id;
    else delete ids.espn;
    const ed=espnDef[id]||{};
    const opta=seasonOptaRow(mlsStatsCache,optaSeason.year,player.sportecId);
    const minutes = verifiedSeasonMinutes(asaXG[player.ids?.asa]?.mins, opta?.normalized_player_minutes);
    output.players.push({ ...player, ...asaFields(asaXG[ids.asa],asaGA[ids.asa],asaPass[ids.asa]), ...minutes, available:minutes.m>0, gradeCoverageVersion:1,optaClubCount:new Set((mlsStatsCache.scoringStints[player.sportecId]||[]).map(r=>r.team_id)).size,
      tk:ed.tackles??null,tkw:ed.tacklesWon??null,blk:ed.blockedShots??null,intc:ed.interceptions??null,
      ...optaGradeFields(opta), ...optaSeasonDisplay(mlsStatsCache,optaSeason.year,player.sportecId), ...currentAdvancedCounts(mlsStatsCache, optaSeason.year, player.sportecId), ids, g: current.g ?? player.g, as: current.as ?? player.as,
      fl, yc, rc, matchLog, matchLogCoverage: matchLogCoverage(matchLog.length, appearances),
      ...currentShots(mlsStatsCache, optaSeason.year, player.sportecId, { matchLog, appearances, asa:asaXG[player.ids?.asa], espnLog:espn[id]?.matchLog }),
      matchGoalCoverage: reconcileMatchGoals(matchLog, current.g ?? player.g, appearances),
      games: appearances ?? matchLog.length });
  }
  console.log(`  [RETAIN] carried ${retained.length} missing player(s), ${retained.filter(p=>p.departed).length} flagged departed`);
  const eligibleLogs = output.players.filter(p=>!p.departed && p.m>900);
  const noLogs = eligibleLogs.filter(p=>p.matchLogCoverage.observed===0).length;
  console.log(`  [ESPN] ${eligibleLogs.length-noLogs}/${eligibleLogs.length} players over 900 minutes have a match log`);

  // Reapply only verified club/name estimates, even for players retained from older snapshots.
  const { applyMarketValues } = require("./src/data/market-values.js");
  let marketStore = null;
  try { marketStore = JSON.parse(fs.readFileSync(path.join(__dirname,"public","data","market-values-cache.json"),"utf8")); } catch {}
  applyMarketValues(output, marketStore);

  output.sourceCoverage.asa = assertAsaCoverage(output,{ season:output.season,players:priorRows });
  const json = JSON.stringify(output);
  const mb = (Buffer.byteLength(json) / 1048576).toFixed(2);

  // Count what we got
  const withXG = output.players.filter(p => p.xg > 0).length;
  const withGA = output.players.filter(p => Number.isFinite(p.totalGA)).length;
  const withTkl = output.players.filter(p => p.tk > 0).length;
  const withMV = output.players.filter(p => p.mv > 0).length;
  const withSalary = output.players.filter(p => p.salary > 0).length;
  const withPass = output.players.filter(p => p.pp > 0).length;

  console.log(`\n  ═══════════════════════════════════════`);
  console.log(`  Candidate data/mls-cache.json (${mb} MB)`);
  console.log(`  ${output.standings.length} teams · ${output.players.length} players · ${gameIds.length} games`);
  console.log(`  Multi-source: ${merged} | Single-source: ${partial} | Skipped: ${skipped}`);
  console.log(`  ─────────────────────────────────────`);
  console.log(`  ESPN     Match logs and box-score stats`);
  console.log(`  ASA      xG: ${withXG} · G+: ${withGA} · Pass%: ${withPass}`);
  const withAer = output.players.filter(p => (p.arl||0) > 0 || (p.clr||0) > 0).length;
  const withOxg = output.players.filter(p => (p.oxg||0) > 0).length;
  const withSv = output.players.filter(p => (p.sv||0) > 0).length;
  console.log(`  MLS Opta  Aerials/Clearances: ${withAer} · Official xG: ${withOxg} · GK saves: ${withSv}`);
  console.log(`  ─────────────────────────────────────`);
  // Data quality check
  const noASA = output.players.filter(p => p.g >= 2 && p.xg === 0);
  if(noASA.length){
    console.log(`  ⚠️  ${noASA.length} players with 2+ goals but NO ASA data:`);
    noASA.sort((a,b)=>b.g-a.g).slice(0,10).forEach(p=>console.log(`     ${p.g}G ${p.n} (${p.t})`));
  }
  console.log(`  ASA directory: ${asaDirectory.length} names | xG data: ${Object.keys(asaXG).length} | G+ data: ${Object.keys(asaGA).length} | Pass data: ${Object.keys(asaPass).length}`);
  console.log(get.report());
  console.log(`  [JOIN] name-matched ${find.stats.resolvedByName} · refused ${find.stats.duplicateRosterName} for a duplicate roster name · refused ${find.stats.alreadyClaimed} already-claimed source rows`);
  console.log(`  ASA      Salaries: ${withSalary}`);
  console.log(`  Now sourced from official MLS (Opta):`);
  console.log(`    season goals, primary assists, fouls, cards, aerials, clearances, pressures and GK save quality`);
  console.log(`  Season: ${SEASON.id} · ${output.generated}\n`);

  // ─── DATA QUALITY ASSERTIONS ───
  // Fail the build if data quality is poor — triggers GitHub Actions email alert
  const issues = [];
  const totalPlayers = output.players.length;
  if (totalPlayers < 600) issues.push(`Only ${totalPlayers} players (expected 600+)`);
  if (output.standings.length < 28) issues.push(`Only ${output.standings.length} teams (expected 30)`);
  // Scale the legacy late-season count floors to the known early-season fixture sample.
  const { minXG, minOpta } = advancedCoverageFloors(regularSeasonResults.results.length);
  if (withXG < minXG) issues.push(`Only ${withXG} players with xG (need ${minXG} for this fixture sample) — ASA may have failed`);
  // [MLS STATS] assert official Opta coverage instead of Sofascore tackles/MV.
  const withMlsStats = output.players.filter(p => (p.arl||0) > 0 || (p.clr||0) > 0 || (p.oxg||0) > 0 || (p.sv||0) > 0).length;
  if (withMlsStats < minOpta) issues.push(`Only ${withMlsStats} players with MLS Opta stats (need ${minOpta} for this fixture sample)`);

  if (issues.length > 0) {
    console.log(`\n  🚨 DATA QUALITY ISSUES DETECTED:`);
    issues.forEach(i => console.log(`     ❌ ${i}`));
    console.log(`\n  Pipeline failing to alert on data quality regression.`);
    console.log(`  Existing cache values were preserved where possible (see fallback logs above).`);
    process.exit(1);
  }
  const outDir = path.join(__dirname, "public", "data"); // [PATHFIX] app reads public/data
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "mls-cache.json"), json);
  {
    fs.writeFileSync(path.join(outDir, "team-form-" + SEASON.id + ".json"), JSON.stringify(clubForm) + "\n");
    console.log(`  ✅ Verified league form for ${Object.keys(clubForm.clubs).length} clubs`);
  }

  {
    fs.writeFileSync(path.join(outDir, "regular-season-results-" + SEASON.id + ".json"), JSON.stringify(regularSeasonResults) + "\n");
    console.log(`  ✅ Verified ${regularSeasonResults.results.length} regular-season results`);
  }

  // Auto-backup if data quality is good
  try {
    // [BACKUP GATE: MLS] key on stats the MLS Opta feed actually provides
    const aer = output.players.filter(p => (p.arl || 0) > 0 || (p.clr || 0) > 0).length;
    const oxg = output.players.filter(p => (p.oxg || 0) > 0).length;
    const xg = output.players.filter(p => p.xg > 0).length;
    if (aer >= 200 && xg >= 50) {
      const backupDir = path.join(__dirname, "data", "backups"); // [PATHFIX] backups stay out of public/
      if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
      const ts = new Date().toISOString().replace(/[:.]/g, "-").substring(0, 19);
      fs.writeFileSync(path.join(backupDir, `mls-cache-${ts}.json`), json);
      // Keep last 10 backups
      const backups = fs.readdirSync(backupDir).filter(f => f.startsWith("mls-cache-")).sort().reverse();
      for (const f of backups.slice(10)) fs.unlinkSync(path.join(backupDir, f));
      console.log(`  💾 Backup saved (aerials:${aer} oxg:${oxg} xg:${xg})`);
    } else {
      console.log(`  ⚠️  Skipped backup — data quality low (aerials:${aer} oxg:${oxg} xg:${xg})`);
    }
  } catch(e) { console.log(`  Backup error: ${e.message}`); }
  console.log("  ✅ Core data quality checks passed");
  if (espnHealth.warning) console.log(espnHealth.warning);
}

main().catch(e => { console.error("\n  ❌ Fatal:", e.message); process.exit(1); });


