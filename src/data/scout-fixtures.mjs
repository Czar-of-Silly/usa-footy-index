import { dateInSeason } from "./feed-season.js";
import { leagueMatches } from "./playoffs.js";
import { verifiedRegularSeasonResults } from "./regular-season-results.js";
import { isUpcomingFixture } from "./scheduled-fixtures.mjs";
import { seasonConfig } from "../season/catalog.js";

const REGULAR="regular-season", PLAYOFFS="playoffs";
const supported=new Set([REGULAR,PLAYOFFS]);
const playoffRounds=new Set(["wild-card","round-one","semifinals","finals","cup"]);
const advancementRounds=new Set(["wild-card","semifinals","finals","cup"]);
const idOf=value=>/^[1-9][0-9]{0,19}$/.test(String(value??""))?String(value):null;
const score=n=>Number.isSafeInteger(n)&&n>=0;
export const scoutFixtureKey = f => f?.competition+":"+f?.id;

// A link pins the provider event and competition rather than assuming the next
// meeting between these two clubs is the one the fan shared.
export function readScoutRequest(query) {
  const q=query instanceof URLSearchParams?query:new URLSearchParams(query);
  if(!q.has("fixture")&&!q.has("competition"))return null;
  const id=idOf(q.get("fixture")), competition=q.get("competition");
  return q.getAll("fixture").length===1&&q.getAll("competition").length===1&&id&&supported.has(competition)
    ? {id,competition} : {invalid:true};
}

export function scoutFixturePath(f) {
  const id=idOf(f?.id);
  return id&&supported.has(f?.competition)?"/opponent-scout?competition="+f.competition+"&fixture="+id:"/opponent-scout";
}

function collect(rows, valid, project) {
  const seen=new Map();
  for(const raw of rows||[]) {
    const id=idOf(raw?.id);
    if(!id)continue;
    const value=valid(raw)?project(raw,id):null;
    if(!seen.has(id))seen.set(id,value);
    else if(JSON.stringify(seen.get(id))!==JSON.stringify(value))seen.set(id,null);
  }
  return [...seen.values()].filter(Boolean);
}

function isVerifiedPlayoffFinal(row) {
  if(row.completed!==true||![row.home,row.away].includes(row.winner)||!score(row.homeScore)||!score(row.awayScore))return false;
  if(row.homeScore!==row.awayScore)
    return row.winner===(row.homeScore>row.awayScore?row.home:row.away)&&row.homePens==null&&row.awayPens==null;
  return score(row.homePens)&&score(row.awayPens)&&row.homePens!==row.awayPens&&row.winner===(row.homePens>row.awayPens?row.home:row.away);
}

export function scoutFixtureIndex({matches,ledger,playoffs,standings,season,now=Date.now()}) {
  const scope=seasonConfig(season);
  if(!scope?.providers||!Number.isFinite(now))return {scheduled:[],upcoming:[],finals:[],results:null};
  const clubs=new Set((standings||[]).map(r=>r?.team).filter(Boolean));
  const valid=f=>clubs.has(f?.home)&&clubs.has(f?.away)&&f.home!==f.away&&dateInSeason(f.date,scope);
  const core=(f,id,competition)=>({id,home:f.home,away:f.away,date:f.date,phase:f.phase,status:f.status,
    inProgress:f.inProgress===true,completed:f.completed===true,competition});
  const results=verifiedRegularSeasonResults(ledger,season,standings);
  const regularFinals=(results||[]).filter(f=>Date.parse(f.date)<=now).map(f=>({...f,completed:true,competition:REGULAR}));
  const finalIds=new Set((results||[]).map(f=>f.id));
  const scheduledRegular=collect(leagueMatches((matches||[]).filter(Boolean),season),valid,(f,id)=>core(f,id,REGULAR))
    .filter(f=>!finalIds.has(f.id)&&!f.completed);
  const validatedPlayoffs=season===2026?collect(playoffs, f=>valid(f)&&playoffRounds.has(f.round), (f,id)=>({
    ...core(f,id,PLAYOFFS),round:f.round,advancePick:advancementRounds.has(f.round),
    homeScore:f.homeScore,awayScore:f.awayScore,homePens:f.homePens,awayPens:f.awayPens,winner:f.winner,
  })):[];
  const scheduled=[...scheduledRegular,...validatedPlayoffs.filter(f=>!f.completed)].filter(f=>
    isUpcomingFixture(f,Date.parse(f.date)-1)||f.inProgress&&!/postpon|cancel|abandon|suspend/i.test(f.status??""));
  const sort=(a,b)=>Date.parse(a.date)-Date.parse(b.date)||scoutFixtureKey(a).localeCompare(scoutFixtureKey(b));
  return {scheduled, upcoming:scheduled.filter(f=>isUpcomingFixture(f,now)).sort(sort),
    finals:[...regularFinals,...validatedPlayoffs.filter(f=>Date.parse(f.date)<=now&&isVerifiedPlayoffFinal(f))],results};
}

export function scoutFixtureFor(index,request,club) {
  if(request) {
    if(request.invalid)return null;
    const key=scoutFixtureKey(request);
    return [...index.finals,...index.scheduled].find(f=>scoutFixtureKey(f)===key)||null;
  }
  if(club)return index.upcoming.find(f=>f.home===club||f.away===club)||null;
  return index.upcoming[0]||null;
}

// Verified current club and season figures only. This names a statistical
// matchup to watch, not a projected starting lineup.
export function scoutBattle(players,fixture,focus,now=Date.now()) {
  if(!isUpcomingFixture(fixture,now))return null;
  const a=focus===fixture.away?fixture.away:fixture.home, b=a===fixture.home?fixture.away:fixture.home;
  const qualified=(p,team)=>p.team===team&&p.rosterConfirmed===true&&!p.departed&&p.mins>=450&&typeof p.name==="string"&&p.name.trim();
  const forward=players.filter(p=>qualified(p,a)&&["offense","forward","fw","fwd"].includes(String(p.position).toLowerCase())&&score(p.recordedGoals)&&p.recordedGoals>0)
    .sort((x,y)=>y.recordedGoals-x.recordedGoals||x.name.localeCompare(y.name))[0];
  const defender=players.filter(p=>qualified(p,b)&&["defense","defender","df","def"].includes(String(p.position).toLowerCase())&&score(p.clearances)&&p.clearances>0)
    .sort((x,y)=>y.clearances-x.clearances||x.name.localeCompare(y.name))[0];
  if(!forward||!defender)return null;
  return {first:{name:forward.name,label:`${forward.recordedGoals} regular-season goals`},
    second:{name:defender.name,label:`${defender.clearances} regular-season clearances`}};
}
