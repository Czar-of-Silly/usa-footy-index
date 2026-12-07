// Lineups are fan selections, keyed by season and resolved only against that season's own player index.
import { playerSlugIndex, slugify } from "../routing/routes.mjs";

export const XI_PATH="/build-your-xi";
const lines={GK:["GK"],DEF3:["LCB","CB","RCB"],DEF4:["LB","LCB","RCB","RB"],MF2:["LCM","RCM"],MF3:["LCM","CM","RCM"],MF4:["LM","LCM","RCM","RM"],AM3:["LAM","CAM","RAM"],FW1:["ST"],FW2:["LS","RS"],FW3:["LW","ST","RW"]};
const row=(group,slots)=>Object.freeze({group,slots:Object.freeze(slots)});
const make=(...rows)=>Object.freeze(rows);
export const XI_FORMATIONS=Object.freeze({
  "4-3-3":make(row("FWD",lines.FW3),row("MID",lines.MF3),row("DEF",lines.DEF4),row("GK",lines.GK)),
  "4-4-2":make(row("FWD",lines.FW2),row("MID",lines.MF4),row("DEF",lines.DEF4),row("GK",lines.GK)),
  "4-2-3-1":make(row("FWD",lines.FW1),row("MID",lines.AM3),row("MID",lines.MF2),row("DEF",lines.DEF4),row("GK",lines.GK)),
  "3-5-2":make(row("FWD",lines.FW2),row("MID",lines.MF3),row("MID",["LM","RM"]),row("DEF",lines.DEF3),row("GK",lines.GK)),
});
export const XI_DEFAULT="4-3-3";
export const XI_MODES=Object.freeze({open:"Open selection",club:"One player per club"});
export const XI_NAMES=Object.freeze({GK:"Goalkeeper",LCB:"Left center back",CB:"Center back",RCB:"Right center back",LB:"Left back",RB:"Right back",LCM:"Left central midfielder",CM:"Central midfielder",RCM:"Right central midfielder",LM:"Left midfielder",RM:"Right midfielder",LAM:"Left attacking midfielder",CAM:"Central attacking midfielder",RAM:"Right attacking midfielder",ST:"Striker",LS:"Left striker",RS:"Right striker",LW:"Left winger",RW:"Right winger"});
export const xiSlots=formation=>(Object.hasOwn(XI_FORMATIONS,formation)?XI_FORMATIONS[formation]:XI_FORMATIONS[XI_DEFAULT]).flatMap(({group,slots})=>slots.map(id=>({id,group})));

export function xiPlayerGroup(position){
  const p=String(position??"").trim().toLowerCase();
  if(["gk","g","goalie","goalkeeper"].includes(p))return "GK";
  if(["df","d","def","defense","defender","defence","defenceman","back","lb","rb","cb"].includes(p))return "DEF";
  if(["mf","m","mid","midfield","midfielder","cm","dm","am","cdm","cam","lm","rm"].includes(p))return "MID";
  if(["fw","f","fwd","forward","offense","offence","striker","winger","attack","st","lw","rw","cf"].includes(p))return "FWD";
  return null;
}
const slugPattern=/^[a-z\d]+(?:-[a-z\d]+)*$/;
const validSlug=slug=>typeof slug==="string"&&slug.length<=100&&slugPattern.test(slug);
const clubOf=p=>p?.rosterConfirmed&&!p?.departed&&typeof p.team==="string"&&/^[A-Z0-9]{2,4}$/.test(p.team)?p.team:null;
export function makeXIPlayerIndex(players,{current=false}={}){
  const input=Array.isArray(players)?players:[];
  const counted=new Map();
  for(const p of input){
    const id=p?.id;
    if(id!==null&&id!==undefined)counted.set(id,(counted.get(id)||0)+1);
  }
  // Use the whole season for slug assignment to align with existing player URLs.
  const safe=input.filter(p=>typeof p?.name==="string"&&!!slugify(p.name)&&p.id!==null&&p.id!==undefined&&counted.get(p.id)===1);
  const index=playerSlugIndex(safe);
  const slugs=Object.create(null), groups={GK:[],DEF:[],MID:[],FWD:[]};
  for(const p of safe) {
    const slug=index.toSlug[p.id],group=xiPlayerGroup(p.position);
    if(!validSlug(slug)||index.fromSlug[slug]!==p||!group||!(Number.isFinite(p.mins)&&p.mins>0))continue;
    const club=clubOf(p);
    if(current&&!club)continue;
    const record={slug,name:p.name,group,club,clubName:club&&(p.teamName||club),grade:p.rated&&Number.isFinite(p.overall)?p.overall:null};
    slugs[slug]=record;
    groups[group].push(record);
  }
  for(const group of Object.values(groups))group.sort((a,b)=>((b.grade??-1)-(a.grade??-1))||a.name.localeCompare(b.name,"en")||a.slug.localeCompare(b.slug,"en"));
  return {slugs,groups};
}

export function xiSelection(raw,index,{allowClubChallenge=true}={}){
  const formation=Object.hasOwn(XI_FORMATIONS,raw?.formation)?raw.formation:XI_DEFAULT;
  const mode=allowClubChallenge&&raw?.mode==="club"?"club":"open";
  const seen=new Set(), clubs=new Set();
  const slots=xiSlots(formation), source=Array.isArray(raw?.slots)?raw.slots:[];
  let dropped=0;
  const selected=slots.map(({group},i)=>{
    if(!source[i])return "";
    const p=validSlug(source[i])?index?.slugs?.[source[i]]:null;
    if(!p||p.group!==group||seen.has(p.slug)||(mode==="club"&&(!p.club||clubs.has(p.club)))){
      dropped++;return "";
    }
    seen.add(p.slug);if(p.club)clubs.add(p.club);
    return p.slug;
  });
  return {formation,mode,slots:selected,dropped};
}

export function xiCandidates(selection,index,slotIndex,search=""){
  const group=xiSlots(selection.formation)[slotIndex]?.group;
  if(!group)return [];
  const others=new Set(selection.slots.filter((x,i)=>i!==slotIndex&&x));
  const clubs=new Set([...others].map(slug=>index.slugs[slug]?.club).filter(Boolean));
  const query=slugify(search).split("-").filter(Boolean);
  return (index.groups[group]||[]).filter(p=>!others.has(p.slug)&&
    (selection.mode!=="club"||(p.club&&!clubs.has(p.club)))&&
    query.every(x=>slugify([p.name,p.club,p.clubName].filter(Boolean).join(" ")).includes(x)));
}

export function xiTransfer(selection,formation,index,options){
  if(!Object.hasOwn(XI_FORMATIONS,formation)||selection.formation===formation)return xiSelection(selection,index,options);
  const prior=xiSlots(selection.formation), next=xiSlots(formation);
  const available=prior.map(({id,group},i)=>({id,group,slug:selection.slots[i]})).filter(x=>x.slug);
  const slots=next.map(({id,group})=>{
    const i=available.findIndex(p=>p.id===id&&p.group===group);
    return i<0?"":available.splice(i,1)[0].slug;
  });
  for(let i=0;i<slots.length;i++)if(!slots[i]){
    const j=available.findIndex(p=>p.group===next[i].group);
    if(j>=0)slots[i]=available.splice(j,1)[0].slug;
  }
  return xiSelection({...selection,formation,slots},index,options);
}

export function xiFromSearch(search,season){
  if(typeof search!=="string"||search.length>1800)return null;
  const params=new URLSearchParams(search);
  if(!params.has("xi"))return null;
  if(["xi","season","formation","challenge"].some(key=>params.getAll(key).length>1))return null;
  const formation=params.get("formation"), mode=params.get("challenge");
  const slots=params.get("xi").split(",");
  if(params.get("season")!==String(season)||!Object.hasOwn(XI_FORMATIONS,formation)||slots.length!==11||slots.some(s=>s&&!validSlug(s))||(mode!==null&&mode!=="club"))return null;
  return {formation,mode:mode??"open",slots};
}

export function xiSharePath(season,selection){
  if(!Number.isInteger(season)||season<1996||season>2099||!Object.hasOwn(XI_FORMATIONS,selection?.formation)||
    !Array.isArray(selection.slots)||selection.slots.length!==11||!selection.slots.some(Boolean)||selection.slots.some(s=>s!==""&&!validSlug(s)))return null;
  return XI_PATH+"?season="+season+"&formation="+selection.formation+(selection.mode==="club"?"&challenge=club":"")+"&xi="+selection.slots.join(",");
}
const storageKey=season=>"ufx-build-your-xi:v1:"+season;
export function readXI(storage,season){
  try{
    const content=storage?.getItem(storageKey(season));
    if(!content||content.length>2000)return null;
    const lineup=JSON.parse(content);
    if(!lineup||!Object.hasOwn(XI_FORMATIONS,lineup.formation)||!Array.isArray(lineup.slots)||lineup.slots.length!==11||
      lineup.slots.some(s=>s!==""&&!validSlug(s)))return null;
    return lineup;
  }catch{return null;}
}
export function writeXI(storage,season,lineup){
  try{
    if(!storage||!xiSharePath(season,lineup))return false;
    storage.setItem(storageKey(season),JSON.stringify({formation:lineup.formation,mode:lineup.mode,slots:lineup.slots}));
    return true;
  }catch{return false;}
}

// Both lineups are independently checked against the same season, formation and rules.
const completeSlots=slots=>Array.isArray(slots)&&slots.length===11&&slots.every(validSlug)&&new Set(slots).size===11;

export function xiMatchFromSearch(search,season,index,{allowClubChallenge=true}={}){
  if(typeof search!=="string"||search.length>3500)return null;
  const q=new URLSearchParams(search);
  if(!q.has("versus")||["season","formation","challenge","versus","xi"].some(key=>q.getAll(key).length>1))return null;
  const formation=q.get("formation"),mode=q.get("challenge")??"open";
  if(q.get("season")!==String(season)||!Object.hasOwn(XI_FORMATIONS,formation)||
    !["open","club"].includes(mode)||(!allowClubChallenge&&mode==="club"))return null;
  const parse=value=>{
    const slots=value?.split(",");
    if(!completeSlots(slots))return null;
    const checked=xiSelection({slots,formation,mode},index,{allowClubChallenge});
    return checked.dropped===0&&checked.slots.every(Boolean)?checked:null;
  };
  const opponent=parse(q.get("versus")), reply=q.has("xi")?parse(q.get("xi")):null;
  if(!opponent||(q.has("xi")&&!reply))return null;
  return {opponent,reply};
}

export function xiMatchPath(season,opponent,reply){
  if(!Number.isInteger(season)||season<1996||season>2099||!Object.hasOwn(XI_FORMATIONS,opponent?.formation)||
    !Object.hasOwn(XI_MODES,opponent?.mode)||!completeSlots(opponent.slots)||
    (reply&&(!completeSlots(reply.slots)||reply.formation!==opponent.formation||reply.mode!==opponent.mode)))return null;
  return XI_PATH+"?season="+season+"&formation="+opponent.formation+
    (opponent.mode==="club"?"&challenge=club":"")+"&versus="+opponent.slots.join(",")+(reply?"&xi="+reply.slots.join(","):"");
}

// A test link is made available only inside Brandon's owner-only preview. Public
// shares still pass through the public-only social-share helper.
export const XI_PREVIEW_ORIGIN="https://usfi-fan-features-preview.czar-of-silly.chatgpt.site";
export function xiPreviewMatchUrl(origin,season,opponent,reply){
  const path=xiMatchPath(season,opponent,reply);
  return origin===XI_PREVIEW_ORIGIN&&path?XI_PREVIEW_ORIGIN+path:null;
}
