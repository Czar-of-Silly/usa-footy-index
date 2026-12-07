import { MLS_TEAMS } from "./teams.mjs";
import { scoutWeek } from "./weekly-pick-recap.mjs";
import { whoStartsRecord } from "../cards/who-starts.mjs";
import { playerSlugIndex } from "../routing/routes.mjs";

export const CLUB_DEBATE_STORAGE = "usfi:club-debate:v1";
export const CLUB_DEBATE_PATH = "/club-debate";
const clubs = new Set(MLS_TEAMS.map(t=>t.abbr));
const slugOk = x => typeof x==="string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x) && x.length<=100;
const editionOk = x => /^(?:19|20)\d{2}(?:-(?:sprint|\d{2}))?$/.test(String(x));
const sections = {
  goalkeeper:"Goalkeeper",gk:"Goalkeeper",keeper:"Goalkeeper",
  defense:"Defender",defender:"Defender",df:"Defender",def:"Defender",
  midfield:"Midfielder",midfielder:"Midfielder",mf:"Midfielder",mid:"Midfielder",
  offense:"Forward",forward:"Forward",fw:"Forward",fwd:"Forward"
};
const prompts = {
  Goalkeeper: "Who would you trust in goal?",
  Defender: "Who gets the nod in defense?",
  Midfielder: "Who gets the nod in midfield?",
  Forward: "Who would you pick up front?",
};
const roleOf = p => Object.hasOwn(sections,String(p?.position??"").toLowerCase())?sections[String(p.position).toLowerCase()]:null;
const validMonday = day => {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(day)))return false;
  const t=new Date(day+"T12:00:00Z");
  return Number.isFinite(t.getTime()) && t.getUTCDay()===1 && t.toISOString().slice(0,10)===day;
};
export function readClubDebateRequest(search) {
  if(typeof search!=="string"||search.length>1000)return {invalid:true};
  const q=new URLSearchParams(search);
  if(["season","club","week","players","pick"].some(key=>q.getAll(key).length>1))return {invalid:true};
  const club=q.get("club"), week=q.get("week"), raw=q.get("players"), pick=q.get("pick"), season=q.get("season");
  if((club!==null&&!clubs.has(club))||(season!==null&&!editionOk(season)))return {invalid:true};
  if(week===null&&raw===null&&pick===null)return {club};
  const slugs=raw?.split(",");
  return club&&season&&validMonday(week)&&slugs?.length===2&&slugs.every(slugOk)&&slugs[0]!==slugs[1]&&
    (pick===null||slugs.includes(pick)) ? {club,week,slugs,pick,season} : {invalid:true};
}

const qualify = (p,club) => p?.team===club && p.rosterConfirmed===true && !p.departed &&
  Number.isSafeInteger(p.mins) && p.mins>=450 &&
  p.rated===true && Number.isFinite(p.overall) && p.overall>=0 && p.overall<=100 &&
  !!roleOf(p) && typeof p.name==="string" && p.name.trim().length>0;

function pairResult(a,b,opts) {
  if(!a||!b||a.slug===b.slug||a.player.name.trim()===b.player.name.trim()||
      !qualify(a.player,opts.club)||!qualify(b.player,opts.club)||a.role!==b.role) return null;
  // Match standard comparison grade/stats source protections; don't put two different GK methods on one debate.
  if(a.role==="Goalkeeper"&&a.player.gkBasis!==b.player.gkBasis)return null;
  const players=[a.player,b.player];
  const record=whoStartsRecord(players,{season:opts.season,generated:opts.generated,archive:!opts.isCurrent,legacy:!opts.isCurrent});
  if(record.state!=="ready"||!record.metrics.length||record.players.some(p=>p.grade===null||p.mins===null))return null;
  return {club:opts.club,clubName:MLS_TEAMS.find(t=>t.abbr===opts.club).name,season:String(opts.season),week:opts.week.key,weekLabel:opts.week.label,
    prompt:prompts[a.role],players,slugs:[a.slug,b.slug],record,pick:opts.pick??null,isCurrentWeek:opts.isCurrentWeek};
}

export function clubDebate({players, club, season, currentSeason=season, generated, request=null, saved=null, now=Date.now()}) {
  if(!Array.isArray(players)||!clubs.has(club)||!editionOk(season)||!Number.isFinite(Date.parse(generated))||!Number.isFinite(now))return null;
  const actualWeek=scoutWeek(now);
  if(!actualWeek||request?.invalid)return null;
  const isCurrent=String(season)===String(currentSeason);
  const week=request?.week ? scoutWeek(request.week+"T12:00:00Z") : actualWeek;
  if(!week||week.key>actualWeek.key||(!isCurrent&&!request?.week))return null;
  if(request?.week&&(request.club!==club||String(request.season)!==String(season)||request.week!==week.key))return null;
  const opts={club,season,generated,week,isCurrent,isCurrentWeek:isCurrent&&actualWeek.key===week.key,pick:request?.pick};
  // Canonical slugs align with player profiles. Refuse unresolved collisions.
  const rows=players.filter(p=>p&&typeof p.name==="string"&&p.name.trim()&&(Number.isSafeInteger(p.id)||typeof p.id==="string"&&p.id.trim()));
  const index=playerSlugIndex(rows), counts=new Map();
  for(const p of rows){
    const slug=index.toSlug[p.id]; counts.set(slug,(counts.get(slug)||0)+1);
  }
  const entry = slug => {
    const player=counts.get(slug)===1?index.fromSlug[slug]:null;
    return player?{slug,player,role:roleOf(player)}:null;
  };
  if(request?.week)return pairResult(entry(request.slugs?.[0]),entry(request.slugs?.[1]),opts);
  if(saved?.club===club&&saved.week===week.key&&String(saved.season)===String(season)){
    const pinned=pairResult(entry(saved.slugs?.[0]),entry(saved.slugs?.[1]),opts);
    if(pinned)return pinned;
  }
  const byRole=new Map();
  for(const p of rows){
    const slug=index.toSlug[p.id];
    if(!qualify(p,club)||!slugOk(slug)||counts.get(slug)!==1)continue;
    const role=roleOf(p);
    if(!byRole.has(role))byRole.set(role,[]);
    byRole.get(role).push({slug,player:p,role});
  }
  const shortlist=[];
  for(const [role,eligible] of byRole) {
    eligible.sort((a,b)=>b.player.mins-a.player.mins||a.slug.localeCompare(b.slug));
    // Use only defensible high-minute pairs in each broad role. Rotate by
    // calendar week; an existing local pick pins its pairing across refreshes.
    for(let i=0;i<Math.min(eligible.length,5);i++)
      for(let j=i+1;j<Math.min(eligible.length,5);j++){
        const result=pairResult(eligible[i],eligible[j],opts);
        if(result)shortlist.push({role,result,order:(i+j)*10+i,key:eligible[i].slug+","+eligible[j].slug});
      }
  }
  shortlist.sort((a,b)=>a.order-b.order||a.role.localeCompare(b.role)||a.key.localeCompare(b.key));
  if(!shortlist.length)return null;
  const roles=[...new Set(shortlist.map(x=>x.role))].sort();
  const number=Math.floor((Date.parse(week.key+"T00:00:00Z")+3*86400000)/(7*86400000));
  const offset=[...club].reduce((a,c)=>a+c.charCodeAt(0),0);
  const mod=(value,length)=>((value%length)+length)%length;
  const role=roles[mod(number+offset,roles.length)];
  const pairs=shortlist.filter(x=>x.role===role);
  return pairs[mod(Math.floor((number+offset)/roles.length),pairs.length)].result;
}

export function clubDebateSharePath(result,pick=null) {
  if(!result||!clubs.has(result.club)||!editionOk(result.season)||!validMonday(result.week)||
      !Array.isArray(result.slugs)||result.slugs.length!==2||!result.slugs.every(slugOk)||result.slugs[0]===result.slugs[1]||pick!==null&&!result.slugs.includes(pick))return null;
  const q=new URLSearchParams({season:String(result.season),club:result.club,week:result.week,players:result.slugs.join(",")});
  if(pick)q.set("pick",pick);
  return CLUB_DEBATE_PATH+"?"+q;
}

const voteKey = ({season,club,week}) => season+":"+club+":"+week;
function votes(storage) {
  try {
    const raw=storage?.getItem(CLUB_DEBATE_STORAGE);
    if(!raw||raw.length>200000)return [];
    const rows=JSON.parse(raw);
    return Array.isArray(rows)?rows.filter(row=>row&&clubDebateSharePath(row,row.pick)&&row.pick).slice(-180):[];
  } catch{return [];}
}
export function readClubDebateVote(storage,scope) {
  return votes(storage).find(row=>voteKey(row)===voteKey(scope))??null;
}
export function saveClubDebateVote(storage,result,pick) {
  if(!result?.isCurrentWeek||!storage||!pick||!clubDebateSharePath(result,pick))return null;
  const rows=votes(storage), key=voteKey(result);
  if(rows.some(row=>voteKey(row)===key))return null;
  const vote={season:result.season,club:result.club,week:result.week,slugs:[...result.slugs],pick};
  try {
    storage.setItem(CLUB_DEBATE_STORAGE,JSON.stringify([...rows,vote].slice(-180)));
    return vote;
  } catch{return null;}
}
