const count = v => Number.isSafeInteger(v) && v >= 0 ? v : null;
const measure = v => Number.isFinite(v) && v >= 0 ? v : null;
const pct = v => Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
const plain = new Intl.NumberFormat("en-US");
const decimal = new Intl.NumberFormat("en-US", {maximumFractionDigits:1, minimumFractionDigits:1});
const snap = new Intl.DateTimeFormat("en-US", {timeZone:"America/New_York",month:"short",day:"numeric",year:"numeric"});
const snapshotDate = at => typeof at==="string" && Number.isFinite(Date.parse(at)) ? snap.format(new Date(at)) : null;

const GROUPS = {
  goalkeeper:"Goalkeeper", gk:"Goalkeeper", keeper:"Goalkeeper",
  defense:"Defender", defender:"Defender", df:"Defender", def:"Defender",
  midfield:"Midfielder", midfielder:"Midfielder", mf:"Midfielder", mid:"Midfielder",
  offense:"Forward", forward:"Forward", fw:"Forward", fwd:"Forward",
};
const group = p => Object.hasOwn(GROUPS,String(p.position ?? "").trim().toLowerCase()) && GROUPS[String(p.position ?? "").trim().toLowerCase()] || null;
const validPlayer = p => p && (typeof p.id==="string" && p.id.trim() || Number.isSafeInteger(p.id)) && typeof p.name==="string" && p.name.trim();

const countStat=(label,k,source)=>({label,source,value:p=>count(p[k])});
const goals=countStat("Goals","recordedGoals","Published season record");
const assists=countStat("Primary assists","assists","Published season record");
const optaCount=(label,k)=>countStat(label,k,"MLS (Opta)");
const optaGoals={label:"Expected goals", source:"MLS (Opta)", value:p=>measure(p.officialXg), format:decimal};
const pass={label:"Pass completion", source:p=>p.passSource==="ASA"||p.passSource==="MLS (Opta)"?p.passSource:null,value:p=>pct(p.passComp),format:decimal,unit:"%"};

const stats = {
  Goalkeeper:[optaCount("Saves","saves"),optaCount("Clean sheets","cleanSheets")],
  Defender:[optaCount("Clearances","clearances"),optaCount("Aerials won","aerials")],
  Midfielder:[optaCount("Chances","chances"),pass,optaCount("Shots assisted","sca")],
  Forward:[goals,optaGoals,assists],
};

function comparableStat({source,value,label,format=plain,unit=""}, pair) {
  const sources=typeof source==="function"?pair.map(source):[source,source];
  if (!sources[0] || sources[0]!==sources[1]) return null;
  const values=pair.map(value);
  if(values.some(v=>v===null))return null;
  return {label,source:sources[0],values,display:values.map(v=>format.format(v)+unit)};
}

function grade(p,minutes) {
  return p.rated===true && minutes>0 && pct(p.overall)!==null ? Math.round(p.overall) : null;
}

function side(p,{archive}) {
  const mins=count(p.mins), overall=grade(p,mins), club=p.teamName||p.team;
  const team = !club ? null : archive ? club : p.departed ? 'Last MLS club: '+club :
    p.rosterConfirmed===true ? club : 'Club unconfirmed';
  return {name:p.name.trim(),team,grade:overall,mins:mins!==null?plain.format(mins):null,
    provisional:overall!==null&&mins<450};
}

export function whoStartsRecord(pair, {season,generated,archive=false,legacy=archive}={}) {
  if (!Array.isArray(pair)||pair.length!==2||!pair.every(validPlayer)) return {state:"select"};
  if (String(pair[0].id)===String(pair[1].id)) return {state:"select"};
  if (!season || pair.some(p=>p.comparisonSeason!=null&&String(p.comparisonSeason)!==String(season))) return {state:"season"};
  const position=group(pair[0]);
  if (!position||position!==group(pair[1])) return {state:"position"};
  // Historical imports often used zero placeholders for advanced stats. Only
  // permit explicit archive-safe display values there, never label them Opta.
  const options=legacy ? (position==="Forward"||position==="Midfielder" ? [goals,assists,pass] : [pass]) : stats[position];
  const metrics=options.map(m=>comparableStat(m,pair)).filter(Boolean).slice(0,2);
  return {state:"ready",position,season:String(season),asOf:snapshotDate(generated),archive,players:pair.map(p=>side(p,{archive})),metrics};
}
