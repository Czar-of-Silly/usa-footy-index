const defenseTypes=[1,2];
const getRef = (value,pattern) => {
  try {
    const url=new URL(value?.$ref);
    return url.hostname==="sports.core.api.espn.com"?url.pathname.match(pattern)?.slice(1):null;
  } catch {return null;}
};
function parseDefense(payload,year,type,id) {
  const season=getRef(payload?.season,/^\/v2\/sports\/soccer\/leagues\/usa\.1\/seasons\/(\d+)$/);
  const stage=getRef(payload?.seasonType,/^\/v2\/sports\/soccer\/leagues\/usa\.1\/seasons\/(\d+)\/types\/(\d+)$/);
  const athlete=getRef(payload?.athlete,/^\/v2\/sports\/soccer\/leagues\/usa\.1\/seasons\/(\d+)\/athletes\/(\d+)$/);
  if(season?.[0]!==String(year)||stage?.[0]!==String(year)||stage?.[1]!==String(type)||
      athlete?.[0]!==String(year)||athlete?.[1]!==String(id))return null;
  const list=payload.splits?.categories?.find(c=>c.name==="defensive")?.stats;
  if(!Array.isArray(list))return null;
  const read=k=>{const row=list.filter(s=>s.name===k);const v=row[0]?.value;return row.length===1&&Number.isSafeInteger(v)&&v>=0?v:null;};
  return {tackles:read("totalTackles"),tacklesWon:read("effectiveTackles"),interceptions:read("interceptions"),blockedShots:read("blockedShots")};
}
async function seasonDefense(get,scope,ids,{concurrency=10,progress=()=>{},pause=100}={}) {
  const CORE="https://sports.core.api.espn.com/v2/sports/soccer/leagues/usa.1/seasons/"+scope.year+"/types";
  let type=null;
  for(const candidate of defenseTypes){
    try{
      const metadata=await get(CORE+"/"+candidate);
      if(metadata?.slug===scope.slug&&Number(metadata.type)===scope.seasonType){type=candidate;break;}
    }catch{}
  }
  if(type===null)throw Error("No verified ESPN core regular-season scope");
  const results=Object.create(null);
  const unique=[...new Set(Array.from(ids).filter(id=>/^\d+$/.test(id)).map(String))];
  for(let i=0;i<unique.length;i+=concurrency){
    await Promise.all(unique.slice(i,i+concurrency).map(async id=>{
      try{
        const p=await get(CORE+"/"+type+"/athletes/"+id+"/statistics");
        const row=parseDefense(p,scope.year,type,id);
        if(row)results[id]=row;
      }catch{}
    }));
    if(i%100<concurrency)progress(Math.min(i+concurrency,unique.length),unique.length);
    if(pause>0)await new Promise(r=>setTimeout(r,pause));
  }
  return results;
}
module.exports={parseDefense,seasonDefense};
