// MLS standings: points, wins, goal difference and goals scored.
// https://www.mlssoccer.com/news/tiebreakers-for-2026-mls-regular-season-standings
// The team cache lacks the later official criteria; don't manufacture an order.
const goalDiff = r => Number.isFinite(r.gd) ? r.gd :
  Number.isFinite(r.gf) && Number.isFinite(r.ga) ? r.gf-r.ga : null;
const criteria = [r=>r.pts,r=>r.w,goalDiff,r=>r.gf];
function compareMlsStandings(a,b) {
  for (const stat of criteria) {
    const x=stat(a),y=stat(b);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    if (x!==y) return y-x;
  }
  return 0;
}
function groups(rows, depth=0) {
  if (rows.length<=1 || depth===criteria.length) return rows.length?[rows]:[];
  const stat=criteria[depth];
  if (rows.some(r=>!Number.isFinite(stat(r)))) return [rows];
  const values=new Map();
  for (const row of rows) {
    const key=stat(row);
    if (!values.has(key)) values.set(key,[]);
    values.get(key).push(row);
  }
  return [...values].sort(([a],[b])=>b-a).flatMap(([,tied])=>groups(tied,depth+1));
}
function rankMlsStandings(rows, config, compare = compareMlsStandings) {
  const list=[...(rows||[])];
  if(config?.table==="single-table" && list.every(r=>Number.isSafeInteger(r.leagueRank)&&r.leagueRank>0) &&
    new Set(list.map(r=>r.leagueRank)).size===list.length)
    return list.sort((a,b)=>a.leagueRank-b.leagueRank).map(r=>({...r,rank:r.leagueRank,rankUnresolved:false}));
  const pool=compare===compareMlsStandings?groups(list):list.sort(compare).map(r=>[r]);
  let rank=1;
  return pool.flatMap(tied=>{
    const group=tied.map(r=>({...r,rank,rankUnresolved:tied.length>1}));
    rank+=tied.length;
    return group;
  });
}
function standingsRankMap(rows, config) {
  return new Map(rankMlsStandings(rows,config).filter(r=>!r.rankUnresolved&&(r.team||r.abbr)).map(r=>[r.team||r.abbr,r.rank]));
}
module.exports = {compareMlsStandings,rankMlsStandings,standingsRankMap};
