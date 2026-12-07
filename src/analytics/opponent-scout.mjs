import { isUpcomingFixture } from "../data/scheduled-fixtures.mjs";

const SUPPORTED_SEASON = 2026;
const HISTORY_LAG = 24 * 60 * 60 * 1000; // No final whistle timestamp in ledger; exclude nearby kickoffs.
const PRIOR_GAMES = 10;
const MIN_TEAM_GAMES = 10;
const MIN_LEAGUE_GAMES = 150;
const SIDE = ["home", "draw", "away"];
const count = value => Number.isSafeInteger(value) && value >= 0;

function datedResults(results) {
  if (!Array.isArray(results)) return [];
  // Caller must supply standings-reconciled regular-season results. Layer in a
  // fail-closed shape check so missing scores never become zeroes or wins.
  const ids = new Set(), rows = [];
  for (const game of results) {
    const time = Date.parse(game?.date);
    if (!game?.id || ids.has(game.id) || !game.home || !game.away || game.home === game.away ||
        !Number.isFinite(time) || !count(game.homeScore) || !count(game.awayScore)) return [];
    ids.add(game.id); rows.push({...game,time});
  }
  return rows.sort((a,b)=>a.time-b.time||String(a.id).localeCompare(String(b.id)));
}

const forClub = (results, club) => results.filter(game=>game.home===club||game.away===club);

function clubForm(results,club) {
  const games=forClub(results,club).slice(-5);
  let goalsFor=0, goalsAgainst=0, points=0;
  for (const game of games) {
    const home=game.home===club;
    const gf=home?game.homeScore:game.awayScore, ga=home?game.awayScore:game.homeScore;
    goalsFor+=gf; goalsAgainst+=ga; points+=gf>ga?3:gf===ga?1:0;
  }
  return {matches:games.length,goalsFor,goalsAgainst,points};
}

const outcome = game => game.homeScore>game.awayScore?0:game.homeScore===game.awayScore?1:2;

function poisson(lambda) {
  const result=[Math.exp(-lambda)];
  for(let i=1;i<=24;i++) result.push(result[i-1]*lambda/i);
  return result;
}

function estimate(home,away,history) {
  if(history.length<MIN_LEAGUE_GAMES) return null;
  const lg={home:0,away:0,outcomes:[1,1,1]};
  for(const g of history) {
    lg.home+=g.homeScore; lg.away+=g.awayScore; lg.outcomes[outcome(g)]++;
  }
  const homeAvg=lg.home/history.length, awayAvg=lg.away/history.length;
  const avg=(homeAvg+awayAvg)/2;
  if(!(avg>0)) return null;
  const ratio=club=>{
    const rows=forClub(history,club);
    if(rows.length<MIN_TEAM_GAMES) return null;
    let scored=0,allowed=0;
    for(const g of rows) {
      const h=g.home===club;
      scored+=h?g.homeScore:g.awayScore; allowed+=h?g.awayScore:g.homeScore;
    }
    const denominator=(rows.length+PRIOR_GAMES)*avg;
    return {attack:(scored+PRIOR_GAMES*avg)/denominator,defense:(allowed+PRIOR_GAMES*avg)/denominator};
  };
  const h=ratio(home), a=ratio(away);
  if(!h||!a) return null;
  const homeGoals=poisson(homeAvg*h.attack*a.defense);
  const awayGoals=poisson(awayAvg*a.attack*h.defense);
  const weights=[0,0,0];
  for(let i=0;i<homeGoals.length;i++) for(let j=0;j<awayGoals.length;j++) {
    weights[i>j?0:i===j?1:2]+=homeGoals[i]*awayGoals[j];
  }
  const sum=weights.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(sum)||sum<=0) return null;
  return {model:weights.map(p=>p/sum),baseline:lg.outcomes.map(n=>n/(history.length+3))};
}

export function opponentScout({fixture,results,season,competition="regular-season",now=Date.now()}={}) {
  const empty = {matches:0,goalsFor:0,goalsAgainst:0,points:0};
  if(!isUpcomingFixture(fixture,now)) return {home:empty,away:empty,lean:null,reason:"not-upcoming"};
  const history=season===SUPPORTED_SEASON ? datedResults(results).filter(g=>g.time+HISTORY_LAG<=now) : [];
  const home=clubForm(history,fixture.home), away=clubForm(history,fixture.away);
  if(competition!=="regular-season") return {home,away,lean:null,reason:"playoffs"};
  const estimated=estimate(fixture.home,fixture.away,history);
  if(!estimated) return {home,away,lean:null,reason:"insufficient"};
  const [h,,a]=estimated.model;
  // A qualitative side comparison only, not a predicted score or publicly
  // calibrated probability. Don't promote a tiny side difference.
  const lean=Math.abs(h-a)<0.08?"even":h>a?"home":"away";
  return {home,away,lean,reason:null};
}

export function backtestOpponentScout(results) {
  const games=datedResults(results);
  let n=0, modelLoss=0, baselineLoss=0, modelBrier=0, baselineBrier=0;
  let modelCorrect=0, baselineCorrect=0, first=null, last=null;
  const maxIndex=probs=>probs.indexOf(Math.max(...probs));
  const brier=(probs,mark)=>probs.reduce((sum,p,i)=>sum+(p-(i===mark?1:0))**2,0);
  for(const game of games) {
    const history=games.filter(p=>p.time+HISTORY_LAG<=game.time);
    const p=estimate(game.home,game.away,history);
    if(!p) continue;
    const mark=outcome(game);
    modelLoss-=Math.log(p.model[mark]); baselineLoss-=Math.log(p.baseline[mark]);
    modelBrier+=brier(p.model,mark); baselineBrier+=brier(p.baseline,mark);
    modelCorrect+=maxIndex(p.model)===mark; baselineCorrect+=maxIndex(p.baseline)===mark;
    first??=game.date; last=game.date; n++;
  }
  const scores=(loss,brier,correct)=>n?{logLoss:loss/n,brier:brier/n,accuracy:correct/n}:null;
  return {fixtures:games.length,scored:n,first,last,outcomes:SIDE,
    model:scores(modelLoss,modelBrier,modelCorrect),baseline:scores(baselineLoss,baselineBrier,baselineCorrect)};
}
