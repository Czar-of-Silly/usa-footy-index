// grading/prepare-player.mjs — canonical inputs for display and grading.
import { normPos } from "./engine.mjs";

// ─── CANONICAL PLAYER PREPARATION (Phase 5.3) ─────────────────────────
// The browser, routes, Ask, and ranking snapshots share this preparation path.
export const safeNum=(v,min,max,def)=>{const n=Number(v);return isNaN(n)?def:Math.max(min,Math.min(max,n));};

export function validatePlayer(r, options){
  const safe=safeNum;
  // A season total is not a rate or a display scale. Reject malformed values, but never
  // replace a valid provider total with an arbitrary ceiling.
  const total = (v, integer = false) => Number.isFinite(v) && v >= 0 && (!integer || Number.isSafeInteger(v)) ? v : null;
  const signed = v => Number.isFinite(v) ? v : null;
  const bounded = (v, max) => Number.isFinite(v) && v >= 0 && v <= max ? v : null;
  // Legacy xPass exporters wrote 0 for missing coverage; preserve that fallback for
  // grading, but retain real zero in the row and allow the full 0–100 domain.
  // Historic SofaScore final-third passes and successful dribbles are measured inputs.
  // The old current cache used difficult passes/nutmegs for these names instead. Do not
  // read those aliases for the current season, even before its cache is regenerated.
  const archive = options?.archive === true;
  // MLS and the archive caches store weight in kg. Reject missing and impossible
  // values instead of inventing a minimum weight or bumping a real lighter player up.
  const weightKg = Number.isFinite(r.wt) && r.wt >= 35 && r.wt <= 180 ? r.wt : null;
  // For verified contemporary rows, number and coverage are inseparable.
  // Old exports are retained for reproducibility; the selected archives use
  // their sourced fields only and never infer missing keeper box scores.
  const covered = options?.coverageAware!==false && (archive || r.gradeCoverageVersion===1);
  const gradeInputs = covered ? {
    tk:total(r.tk,true), tkw:total(r.tkw,true), blk:total(r.blk,true),
    xg:total(r.xg), xa:total(r.xa),
    pc:archive ? (r.pp>0 || r.passSrc==="asa:observed" ? bounded(r.pp,100):null)
      : (bounded(r.asaPassPct,100) ?? bounded(r.optaPassPct,100)),
    gp:signed(r.gp), gs:signed(r.gs), gdr:signed(r.gdr), gdf:signed(r.gdf), gi:signed(r.gi),
    kp:total(r.kp,true), sca:total(r.sca,true), prs:total(r.prs,true), intc:total(r.intc,true), arl:total(r.arl,true),
    ftp:archive && r.ftp>0 ? total(r.ftp,true):null, drb:archive && r.drb>0 ? total(r.drb,true):null,
    oxg:archive?null:total(r.oxg),chc:archive?null:total(r.chc,true),clr:archive?null:total(r.clr,true),
    flSuf:archive?null:total(r.flSuf,true),arlPct:archive?null:bounded(r.arlPct,100),
    esc:archive?null:bounded(r.esc,1),presR:archive?null:signed(r.presR),passPerf:signed(r.passPerf),
    sv:archive?null:total(r.keeperCounts?.saves,true),cs:archive?null:total(r.keeperCounts?.cleanSheets,true),
    gaCon:archive?null:total(r.keeperCounts?.goalsConceded,true),
    appearances:archive?null:total(r.matchLogCoverage?.expected,true),
    gkEff:archive?null:signed(r.gkEfficiency),mlsPrs:archive?null:total(r.mlsPressures,true),
    dpas:archive?null:total(r.dfp===undefined?r.mlsDifficultPasses:r.dfp,true),
    gkPassPerf:archive?null:signed(r.mlsPassingPerformance),
    gkPassPct:archive?null:bounded(r.optaPassPct,100),
    gkDpasPct:archive?null:bounded(r.mlsDifficultPassesPct,1),
    claim:[r.mlsIntCorner,r.mlsIntHeld].every(x=>total(x,true)!==null) && !archive?r.mlsIntCorner+r.mlsIntHeld:null,
    sweep:[r.mlsIntCross,r.mlsIntFisted].every(x=>total(x,true)!==null) && !archive?r.mlsIntCross+r.mlsIntFisted:null,
    aero:!archive && total(r.mlsAerialsWon,true)!==null && r.mlsAerialsTotal>0 &&
      r.mlsAerialsWon<=r.mlsAerialsTotal ? r.mlsAerialsWon/r.mlsAerialsTotal : null,
  } : null;
  // Old archive passing/dribbling/defensive exports still have some ambiguous
  // zeros. Preserve genuinely observed providers; do not claim every zero has provenance.
  return ({
        gradeInputs, n:String(r.n).slice(0,40),t:String(r.t).slice(0,5),p:normPos(r.p),a:safe(r.a,15,45,25),ht:safe(r.ht,155,205,null),wt:weightKg,
        // Match the cache validator’s season ceiling, including provider-counted stoppage time.
        m:Number.isFinite(r.m)?safe(r.m,0,40*90*1.2,null):null,g:total(r.g,true) ?? 0,as:total(r.as,true) ?? 0,xg:total(r.xg),xa:total(r.xa),
        pp:bounded(r.pp,100) ?? 75,xpp:bounded(r.xpp,100) ?? 75,gs:signed(r.gs) ?? 0,gp:signed(r.gp) ?? 0,gdr:signed(r.gdr) ?? 0,gdf:signed(r.gdf) ?? 0,gi:signed(r.gi) ?? 0,
        mv:safe(r.mv,0,50e6,500000),tk:total(r.tk,true),tkw:total(r.tkw,true),departed:r.departed===true,blk:total(r.blk,true) ?? 0,sh:total(r.sh,true),so:total(r.so,true),fl:total(r.fl,true) ?? 0,yc:total(r.yc,true) ?? 0,rc:total(r.rc,true) ?? 0,
        kp:total(r.kp,true) ?? 0,sca:total(r.sca,true) ?? 0,prgp:null,ftp:archive?(total(r.ftp,true) ?? 0):null,archiveGkFtp:archive?(total(r.ftp,true) ?? 0):null,prs:total(r.prs,true) ?? 0,intc:total(r.intc,true) ?? 0,arl:total(r.arl,true) ?? 0,drb:archive?(total(r.drb,true) ?? 0):null,prgc:null,/*3B-FIELDS*/oxg:total(r.oxg) ?? 0,chc:total(r.chc,true) ?? 0,gop:total(r.gop,true) ?? 0,arlPct:bounded(r.arlPct,100) ?? 0,arlLost:total(r.arlLost,true) ?? 0,clr:total(r.clr,true) ?? 0,presR:signed(r.presR) ?? 0,esc:bounded(r.esc,1) ?? 0,dist:total(r.dist) ?? 0,spd:total(r.spd) ?? 0,nut:total(r.nut,true),flSuf:total(r.flSuf,true) ?? 0,xsv:total(r.xsv) ?? 0,gkEff:signed(r.gkEff) ?? 0,passPerf:signed(r.passPerf) ?? 0,headshot:r.headshot||null,
        matchLog:Array.isArray(r.matchLog)?r.matchLog:[],
        sal:safe(r.guaranteedComp||r.baseSalary||r.salary,0,40e6,0),
        sv:total(r.sv,true) ?? 0,cs:total(r.cs,true) ?? 0,gaCon:total(r.ga_conceded,true) ?? 0,
        /*GKMLS*/gkEfficiency:signed(r.gkEfficiency) ?? 0,gkSavesMLS:total(r.gkSavesMLS,true) ?? 0,mlsPressures:total(r.mlsPressures,true) ?? 0,mlsDifficultPasses:archive?null:total(r.dfp===undefined?r.mlsDifficultPasses:r.dfp,true),mlsPassingPerformance:signed(r.mlsPassingPerformance) ?? 0,mlsDifficultPassesPct:bounded(r.mlsDifficultPassesPct,1) ?? 0,mlsPassesPct:bounded(r.mlsPassesPct,100) ?? 0,mlsIntCorner:total(r.mlsIntCorner,true) ?? 0,mlsIntHeld:total(r.mlsIntHeld,true) ?? 0,mlsIntCross:total(r.mlsIntCross,true) ?? 0,mlsIntFisted:total(r.mlsIntFisted,true) ?? 0,mlsAerialsWon:total(r.mlsAerialsWon,true) ?? 0,mlsAerialsTotal:total(r.mlsAerialsTotal,true) ?? 0,
        isDP:!!r.isDP,isU22:!!r.isU22,isIntl:!!r.isInternational,isHG:!!r.isHomegrown,isLoaned:!!r.isLoanedOut,rosterCat:r.rosterCategory||null,sportecId:r.sportecId||null,
        prevTeam:r.prevTeam||null,localHeadshot:r.localHeadshot||null,
      });}

export function preparePlayerForGrading(r,i){
  const id="p"+i, n90s=(r.m??0)/90;
  // Zero/missing minutes never enter the rated pool. A nonzero divisor keeps this pure
  // transform safe for those roster rows without treating them as having played minutes.
  const p90=n90s>0?n90s:1, games=Math.max(1,Math.round(n90s));
  if (r.gradeInputs) {
    const x=r.gradeInputs;
    const per90=v=>v==null?null:v/p90;
    const sum=values=>values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0):null;
    const apps=x.appearances;
    const perApp=v=>apps>0 && v!=null ? v/apps : null;
    return {id,n90s,raw:r,coverageAware:true,pos:r.p,isGK:r.p==="Goalkeeper"||r.p==="GK",
      tk90:per90(x.tk),tkwPct:x.tk>=8&&x.tkw!=null&&x.tkw<=x.tk?x.tkw/x.tk:null,blk90:per90(x.blk),
      xg90:per90(x.xg),xa90:per90(x.xa),pc:x.pc,pga:per90(x.gp),
      tga:per90(sum([x.gs,x.gp,x.gdr,x.gdf,x.gi])),dga:per90(sum([x.gdf,x.gi])),
      kp90:per90(x.kp),sca90:per90(x.sca),archiveGkFtp90:per90(x.ftp),ftp90:per90(x.ftp),
      prs90:per90(x.prs),intc90:per90(x.intc),arl90:per90(x.arl),drb90:per90(x.drb),
      oxg90:per90(x.oxg),chc90:per90(x.chc),clr90:per90(x.clr),flSuf90:per90(x.flSuf),
      arlPctV:x.arlPct,gdrV:per90(x.gdr),escV:x.esc,presRV:x.presR,passPerfV:x.passPerf,
      sv90:per90(x.sv),csRate:perApp(x.cs),gaCon90:per90(x.gaCon),gkEff90:perApp(x.gkEff),
      svMls90:per90(x.sv),mlsPrs90:per90(x.mlsPrs),dpas90:per90(x.dpas),passPerf90:perApp(x.gkPassPerf),
      dpasPct:x.gkDpasPct,passesPctMls:x.gkPassPct,claim90:per90(x.claim),sweep90:per90(x.sweep),aerWonRate:x.aero};
  }
  return{id,tk90:(r.tk||0)/p90,tkwPct:(r.tk>=8?(r.tkw||0)/r.tk:0),blk90:(r.blk||0)/p90,xg90:(r.xg||0)/p90,xa90:(r.xa||0)/p90,pc:r.pp||75,pga:(r.gp||0)/p90,tga:((r.gs||0)+(r.gp||0)+(r.gdr||0)+(r.gdf||0)+(r.gi||0))/p90,dga:((r.gdf||0)+(r.gi||0))/p90,kp90:(r.kp||0)/p90,sca90:(r.sca||0)/p90,archiveGkFtp90:Number.isFinite(r.archiveGkFtp)?r.archiveGkFtp/p90:null,ftp90:Number.isFinite(r.ftp)?r.ftp/p90:null,prs90:(r.prs||0)/p90,intc90:(r.intc||0)/p90,arl90:(r.arl||0)/p90,drb90:Number.isFinite(r.drb)?r.drb/p90:null,/*STEP4*/oxg90:(r.oxg||0)/p90,chc90:(r.chc||0)/p90,clr90:(r.clr||0)/p90,flSuf90:(r.flSuf||0)/p90,arlPctV:(r.arlPct||0),n90s,gdrV:(r.gdr||0)/p90,escV:(r.esc||0),presRV:(r.presR||0),passPerfV:(r.passPerf||0),
        // GK-specific
        isGK:(r.p==="GK"||r.p==="Goalkeeper"),pos:r.p,sv90:(r.sv||0)/p90,csRate:games>0?(r.cs||0)/games:0,gaCon90:games>0?(r.gaCon||0)/p90:0,gkEff90:games>0?(r.gkEfficiency||0)/games:0,svMls90:(r.gkSavesMLS||0)/p90,mlsPrs90:(r.mlsPressures||0)/p90,dpas90:Number.isFinite(r.mlsDifficultPasses)?r.mlsDifficultPasses/p90:null,passPerf90:games>0?(r.mlsPassingPerformance||0)/games:0,dpasPct:(r.mlsDifficultPassesPct||0),passesPctMls:(r.mlsPassesPct||r.pc||0),claim90:((r.mlsIntCorner||0)+(r.mlsIntHeld||0))/p90,sweep90:((r.mlsIntCross||0)+(r.mlsIntFisted||0))/p90,aerWonRate:(r.mlsAerialsTotal>0?(r.mlsAerialsWon||0)/r.mlsAerialsTotal:0),
        raw:r};}

