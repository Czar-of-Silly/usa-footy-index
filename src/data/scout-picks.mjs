// Local fan picks only: no writes to a service, no aggregate votes or odds.
export const SCOUT_STORAGE = "usfi:opponentScout:picks:v1";
const OUTCOMES = ["home","draw","away"];
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const kickoffOf=date=>typeof date==="string"&&TIMESTAMP.test(date)?Date.parse(date):NaN;
const allowedCode=x=>typeof x==="string"&&/^[A-Z0-9]{2,6}$/.test(x);
const validSeason=x=>/^(?:20\d{2}(?:-(?:\d{2}|sprint))?)$/.test(String(x));
const validId=x=>(typeof x==="string"||Number.isSafeInteger(x))&&/^[A-Za-z0-9_.:-]{1,100}$/.test(String(x));
const goal=x=>Number.isInteger(x)&&x>=0;
export function scoutIdentity(season, f) {
  if(!validSeason(season)||!validId(f?.id)||!allowedCode(f?.home)||!allowedCode(f?.away)||
    f.home===f.away||!["regular-season","playoffs"].includes(f.competition)) return null;
  return JSON.stringify([String(season),f.competition,String(f.id),f.home,f.away]);
}
export function scoutChoices(f) {
  return f?.competition==="regular-season"?OUTCOMES
    :f?.competition==="playoffs"&&f.advancePick===true?["home","away"]:[];
}
export function scoutCanPick(season,f,now,previous) {
  const kickoff=kickoffOf(f?.date), key=scoutIdentity(season,f);
  return Boolean(key&&scoutChoices(f).length&&!f.completed&&!f.inProgress&&!f.cancelled&&!/postpon|cancel|abandon|suspend/i.test(f.status||"")&&
    Number.isFinite(now)&&Number.isFinite(kickoff)&&now<kickoff&&
    (!previous||(previous.key===key&&now<kickoffOf(previous.date)&&now>=previous.savedAt)));
}
export function scoutSavePick(season,f,choice,now,lean,previous=null) {
  if(!scoutCanPick(season,f,now,previous)||!scoutChoices(f).includes(choice)) return null;
  const key=scoutIdentity(season,f);
  return {key,season:String(season),id:String(f.id),competition:f.competition,home:f.home,away:f.away,
    // A published change to kickoff cannot reopen a pick that already locked.
    date:previous&&kickoffOf(previous.date)<kickoffOf(f.date)?previous.date:f.date,
    choice,savedAt:now,advancePick:f.advancePick===true,round:f.competition==="playoffs"&&(previous?.round==="cup"||f.round==="cup")?"cup":null,
    // Preserve exactly the first lean that was visible while making this pick, never a retrospective one.
    lean:previous?previous.lean:f.competition==="regular-season"&&OUTCOMES.includes(lean)?lean:null};
}
function plausiblePick(p) {
  return p&&scoutIdentity(p.season,p)===p.key&&scoutChoices(p).includes(p.choice)&&
    Number.isFinite(p.savedAt)&&p.savedAt<kickoffOf(p.date)&&
    (p.lean===null||p.competition==="regular-season"&&OUTCOMES.includes(p.lean));
}
export function readScoutPicks(storage) {
  let raw;
  try {raw=storage.getItem(SCOUT_STORAGE);} catch {return {ok:false,picks:[]};}
  try {
    const rows=raw?JSON.parse(raw):[];
    if(!Array.isArray(rows)) return {ok:true,picks:[]};
    const unique=new Map();
    rows.filter(plausiblePick).forEach(p=>{
      if(!unique.has(p.key)||unique.get(p.key).savedAt<p.savedAt)unique.set(p.key,p);
    });
    return {ok:true,picks:[...unique.values()]};
  } catch {return {ok:true,picks:[]};}
}
export function writeScoutPick(storage,season,f,choice,now,lean) {
  const loaded=readScoutPicks(storage), key=scoutIdentity(season,f);
  if(!loaded.ok) return {status:"unavailable",picks:loaded.picks};
  const next=scoutSavePick(season,f,choice,now,lean,loaded.picks.find(p=>p.key===key));
  if(!next) return {status:"locked",picks:loaded.picks};
  const picks=[...loaded.picks.filter(p=>p.key!==key),next];
  try {
    storage.setItem(SCOUT_STORAGE,JSON.stringify(picks));
    return {status:"saved",picks};
  } catch {return {status:"unavailable",picks:loaded.picks};}
}
function outcome(p,final) {
  if(p.competition==="playoffs") {
    if(final.advancePick!==true)return null;
    return final.winner===p.home?"home":final.winner===p.away?"away":null;
  }
  if(!goal(final.homeScore)||!goal(final.awayScore)) return null;
  return final.homeScore===final.awayScore?"draw":final.homeScore>final.awayScore?"home":"away";
}
export function scoutPickResult(p, verifiedFinals) {
  if(!plausiblePick(p)||!Array.isArray(verifiedFinals))return null;
  // The caller supplies verified finals. Refuse fixture aliases, changed participants,
  // earlier starts the saved pick couldn't predate, and contradictory duplicate finals.
  const rows=verifiedFinals.filter(f=>scoutIdentity(f?.season??p.season,f)===p.key);
  if(!rows.length||rows.some(f=>!(kickoffOf(f.date)>p.savedAt)))return null;
  const outcomes=rows.map(f=>outcome(p,f));
  if(!outcomes[0]||outcomes.some(x=>x!==outcomes[0]))return null;
  return {outcome:outcomes[0],correct:p.choice===outcomes[0],leanCorrect:p.lean===null?null:p.lean===outcomes[0]};
}
