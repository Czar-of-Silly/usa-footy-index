const { MLS_REGULAR_SEASON } = require("./current-scoring.js");

// Only additive totals are summed. Peak speed is a max. Provider model rates
// are never averaged without a known denominator and an established definition.
const totals = [
  "normalized_player_minutes","xG","tackling_games_air_won","tackling_games_air_lost",
  "tackling_games_air_sum","defensive_clearances","adv_player_pressure_count",
  "assists_shot_at_goal","chances","goal_opportunities","distance_covered","fouls_suffered",
  "goalkeeper_saves","clean_sheets","goals_conceded","adv_x_saves","passes_sum","passes_successful_sum",
  "interceptions_corner","interceptions_held","interceptions_cross","interceptions_fisted",
];
const rates = [
  "xG_efficiency","adv_pressure_resistance_ratio","adv_escape_rate","adv_passing_performance",
  "adv_keeper_efficiency","adv_difficult_passes_successful_ratio",
];
const keys = [...totals,...rates,"maximum_speed"];
const count = v => Number.isFinite(v) && v >= 0 ? v : null;
const signed = v => Number.isFinite(v) ? v : null;
const round = (v, digits=0) => {
  const mult = 10 ** digits;
  return Number.isFinite(v) ? Math.round(v * mult) / mult : null;
};
function optaGradeStint(row) {
  return Object.fromEntries(keys.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));
}
function seasonOptaRow(cache,year,id) {
  const meta=cache?.meta, raw=cache?.scoringStints?.[id];
  if (meta?.competition_id!==MLS_REGULAR_SEASON||!meta.season_id||!id||!Array.isArray(raw)||!raw.length) return null;
  const scoped=p=>p?.player_id===id&&!!p.team_id&&p.competition_id===meta.competition_id&&p.season_id===meta.season_id&&p.season===year;
  if (!raw.every(scoped)) return null;
  const byClub=new Map();
  for(const r of raw){
    const prev=byClub.get(r.team_id);
    if(prev && keys.some(k=>!Object.is(prev[k]??null,r[k]??null))) return null;
    byClub.set(r.team_id,r);
  }
  const single=byClub.size===1, legacy=cache.players?.[id];
  // Older data has only a first-club summary. It is safe only when the stints
  // prove that row is the only club. Never divide a first-club total by season minutes.
  if(single && !meta.gradeStints && scoped(legacy)&&byClub.has(legacy.team_id)) return legacy;
  if(!meta.gradeStints) return null;
  const active=[...byClub.values()].filter(r=>r.normalized_player_minutes!==0);
  // If every verified club has zero minutes, keep measured zeros as sourced.
  const stints=active.length?active:[...byClub.values()];
  if(stints.length===1) return stints[0];
  const output={};
  for(const k of [...totals,"maximum_speed"]){
    const values=stints.map(r=>count(r[k]));
    output[k]=values.includes(null)?null:k==="maximum_speed"?Math.max(...values):values.reduce((s,v)=>s+v,0);
  }
  for(const k of rates)output[k]=null;
  return output;
}
function percentage(pairsWon,pairsTotal) {
  return count(pairsWon)!==null && count(pairsTotal)>0 && pairsWon<=pairsTotal ? 100*pairsWon/pairsTotal : null;
}
function optaGradeFields(row) {
  const r=row||{};
  const passPct=percentage(r.passes_successful_sum,r.passes_sum);
  return {
    arl:count(r.tackling_games_air_won),arlLost:count(r.tackling_games_air_lost),
    arlPct:round(percentage(r.tackling_games_air_won,r.tackling_games_air_sum)),
    clr:count(r.defensive_clearances),prs:count(r.adv_player_pressure_count),
    presR:round(r.adv_pressure_resistance_ratio,2),esc:round(r.adv_escape_rate,2),
    sca:count(r.assists_shot_at_goal),chc:count(r.chances),gop:count(r.goal_opportunities),
    passPerf:round(r.adv_passing_performance,1),
    oxg:round(count(r.xG),2),xge:round(r.xG_efficiency,2),
    dist:count(r.distance_covered)===null?null:round(r.distance_covered/1000),spd:round(count(r.maximum_speed),1),
    flSuf:count(r.fouls_suffered),
    sv:count(r.goalkeeper_saves),cs:count(r.clean_sheets),ga_conceded:count(r.goals_conceded),
    xsv:round(count(r.adv_x_saves),1),gkEff:round(signed(r.adv_keeper_efficiency),1),
    gkEfficiency:round(signed(r.adv_keeper_efficiency),1),gkSavesMLS:count(r.goalkeeper_saves),
    mlsPressures:count(r.adv_player_pressure_count),mlsPassingPerformance:round(r.adv_passing_performance,1),
    mlsDifficultPassesPct:round(r.adv_difficult_passes_successful_ratio,2),mlsPassesPct:passPct,
    mlsIntCorner:count(r.interceptions_corner),mlsIntHeld:count(r.interceptions_held),
    mlsIntCross:count(r.interceptions_cross),mlsIntFisted:count(r.interceptions_fisted),
    mlsAerialsWon:count(r.tackling_games_air_won),mlsAerialsTotal:count(r.tackling_games_air_sum),
  };
}
module.exports = { optaGradeStint, seasonOptaRow, optaGradeFields };
