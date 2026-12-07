import { attemptLabel, runPage } from "../data/refresh-attempt.mjs";
// pages/methodology.jsx — extracted verbatim from the former inline app (Phase 5.3). Do not edit behaviour here without tests.
import { archiveAuxiliary } from "../analytics/archive.mjs";
import { feedWindowContains } from "../season/catalog.js";
import { espnBoxscoreHealth } from "../data/source-health.js";
import { T } from "../theme.mjs";
import { fmtET, fmtETTime, nextRefreshUTC } from "../util/format.mjs";

export function GradeFlow({isMobile}){
  const steps=[["Per-90 rate","Most counting inputs use rates per 90 minutes"],["Sample shrinkage","Pulled toward the league mean by 8 nineties"],["League percentile","Ranked against every outfielder (keepers against keepers)"],["Position weights","Sub-grades blended with weights that fit the role, then measured against a position reference"],["Index Grade (0\u201399)","Blend \u00f7 position reference, ^0.9, \u00d7 99; capped at 99"]];
  return <div style={{margin:"14px 0 6px",border:`1px solid ${T.border}`,borderTop:`3px solid ${T.ink}`,background:T.surface,padding:isMobile?"12px 12px":"14px 16px"}}>
    <div style={{fontFamily:T.mono,fontSize:11,fontWeight:700,letterSpacing:"0.2em",textTransform:"uppercase",color:T.accent,marginBottom:10}}>How a grade is made</div>
    <ol style={{listStyle:"none",padding:0,margin:0,display:"grid",gridTemplateColumns:isMobile?"1fr":"repeat(5,1fr)",gap:isMobile?0:0}}>
      {steps.map(([t,d],i)=><li key={t} style={{position:"relative",padding:isMobile?"10px 0 10px 40px":"6px 18px 6px 0",borderBottom:isMobile&&i<4?`1px dotted ${T.borderLt}`:"none",borderRight:!isMobile&&i<4?`1px dotted ${T.border}`:"none",marginRight:!isMobile&&i<4?14:0}}>
        <span aria-hidden="true" style={{position:"absolute",left:isMobile?0:"auto",top:isMobile?10:"auto",fontFamily:T.display,fontWeight:900,fontSize:isMobile?26:30,color:T.accent,lineHeight:1,...(isMobile?{}:{position:"static",display:"block",marginBottom:4})}}>{i+1}</span>
        <div style={{fontFamily:T.serif,fontWeight:700,fontSize:15,color:T.ink,lineHeight:1.2}}>{t}</div>
        <div style={{fontFamily:T.sans,fontSize:12.5,color:T.textDim,marginTop:3,lineHeight:1.4}}>{d}</div>
        {!isMobile&&i<4&&<span aria-hidden="true" style={{position:"absolute",right:-11,top:"46%",fontFamily:T.mono,fontSize:14,color:T.textMute,background:T.surface,lineHeight:1}}>{"\u2192"}</span>}
      </li>)}
    </ol>
  </div>;
}

export function MethodologyView({season,currentSeason,cacheMeta,pipeStatus,refreshAttempt,rankHistory,players,teams,standings,isMobile,onTab,onGrading}){
  // 6B preflight: pipeline health and ranking snapshots describe the CURRENT cache. Under an archive
  // season they are not merely stale — they are about a different season entirely.
  const _aux=archiveAuxiliary(season,currentSeason,{pipeStatus,rankHistory});/*6B-METHARCHIVE*/
  const isArchive=_aux.isArchive;
  pipeStatus=_aux.pipeStatus;rankHistory=_aux.rankHistory;
  const gen=cacheMeta&&cacheMeta.generated?Date.parse(cacheMeta.generated):null;
  const ageH=gen?Math.round((Date.now()-gen)/36e5):null;
  const graded=players.filter(p=>p.rated!==false&&p.overall!=null).length;
  const departed=players.filter(p=>p.departed).length;
  const withMV=players.filter(p=>+p.marketValue>0).length;
  const withLog=players.filter(p=>p.matchLog&&p.matchLog.length>=5).length;
  const snaps=Array.isArray(rankHistory)?rankHistory:[];
  const clubsInTable=new Set((standings||[]).map(row=>row.team).filter(Boolean));
  const gradedClubs=teams.filter(t=>clubsInTable.has(t.abbr)&&t.count>0&&Number.isFinite(t.overall)).length;
  const planned=nextRefreshUTC();
  const nxt=!isArchive&&feedWindowContains(season,planned)?planned:null;
  const updating=!isArchive&&feedWindowContains(season,Date.now());
  const nextLabel=isArchive?"Archive; not scheduled":nxt?fmtETTime(nxt):"Paused until a verified season is active";
  const steps=pipeStatus&&pipeStatus.steps?pipeStatus.steps:null;
  const espnCoverage=espnBoxscoreHealth(cacheMeta?.espnBoxscores);
  const stale=updating&&ageH!=null&&ageH>96;
  const H=(t,id)=><h3 id={id} style={{fontFamily:T.display,fontWeight:700,fontSize:isMobile?22:26,color:T.ink,margin:"34px 0 10px",lineHeight:1.15,scrollMarginTop:80}}>{t}</h3>;
  const P=(c)=><p style={{fontFamily:T.serif,fontSize:15,lineHeight:1.65,color:T.text,margin:"0 0 12px"}}>{c}</p>;
  const K=(c)=><code style={{fontFamily:T.mono,fontSize:12.5,background:T.card,padding:"1px 5px",border:`1px solid ${T.borderLt}`}}>{c}</code>;
  const Row=(l,v,ok)=><div style={{display:"flex",justifyContent:"space-between",gap:12,padding:"7px 0",borderBottom:`1px dotted ${T.borderLt}`,fontFamily:T.mono,fontSize:12}}><span style={{color:T.textDim}}>{l}</span><span style={{color:ok===false?T.red:ok===true?T.green:T.ink,fontWeight:700,textAlign:"right"}}>{v}</span></div>;
  const W=(rows)=><div style={{overflowX:"auto"}}><table style={{borderCollapse:"collapse",width:"100%",fontFamily:T.mono,fontSize:12,margin:"6px 0 12px"}}><thead><tr>{["Position","Attack","Creativity","Goals Added","Carrying","Passing","Defense"].map(h=><th key={h} style={{textAlign:h==="Position"?"left":"right",padding:"6px 8px",borderBottom:`2px solid ${T.ink}`,fontWeight:700,fontSize:11.5,letterSpacing:1,color:T.textDim}}>{h.toUpperCase()}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r[0]}>{r.map((c,i)=><td key={i} style={{textAlign:i?"right":"left",padding:"6px 8px",borderBottom:`1px dotted ${T.borderLt}`,fontWeight:i?400:700,color:T.ink}}>{i?(c*100).toFixed(0)+"%":c}</td>)}</tr>)}</tbody></table></div>;
  const toc=[["status","Data status"],["grade","How a grade is built"],["weights","Position weights"],["gk","Goalkeepers"],["team","Team grade, table, power rank"],["metric-coverage","Passing and carrying"],["form","Match ratings & form"],["articles","Articles"],["sources","Sources"],["schedule","Update schedule"],["limits","Limitations"]];
  return <div style={{maxWidth:820,margin:"0 auto"}}>
    <div style={{fontFamily:T.mono,fontSize:11.5,fontWeight:700,letterSpacing:"0.2em",textTransform:"uppercase",color:T.accent}}>Methodology {"·"} Data status</div>
    <h2 style={{fontFamily:T.display,fontWeight:700,fontSize:isMobile?30:40,color:T.ink,margin:"6px 0 8px",lineHeight:1.05,letterSpacing:-.5}}>How the Index works</h2>
    <p style={{fontFamily:T.serif,fontStyle:"italic",fontSize:16,color:T.textDim,margin:"0 0 18px"}}>What the numbers mean, where they come from, when they update, and where they fall short.</p>
    <nav aria-label="On this page" style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:6}}>{toc.map(([id,l])=><a key={id} href={"#"+id} onClick={e=>{e.preventDefault();const el=document.getElementById(id);if(el)el.scrollIntoView({behavior:"smooth",block:"start"});}} style={{fontFamily:T.mono,fontSize:11.5,letterSpacing:.5,color:T.ink,border:`1px solid ${T.border}`,padding:"4px 9px",textDecoration:"none",background:T.card}}>{l}</a>)}</nav>

    {H("Data status","status")}
    <div style={{border:`1px solid ${stale?T.red:T.border}`,background:T.surface,padding:isMobile?"12px 14px":"14px 18px"}}>
      {Row("Last successful data update",gen?fmtETTime(gen)+(ageH!=null?` (${ageH<1?"under an hour":ageH+" h"} ago)`:""):"—",gen?!stale:false)}
      {!isArchive&&Row("Last refresh attempt",<a href={runPage(refreshAttempt?.attempt)} style={{color:"inherit"}}>
        {refreshAttempt?.attempt
          ? attemptLabel(refreshAttempt.attempt)+" · "+fmtETTime(refreshAttempt.attempt.at)
          : refreshAttempt===null?"Checking…":refreshAttempt?.available?"No attempt recorded this season":"Attempt status unavailable"}
      </a>,refreshAttempt?.attempt?.state==="passed"?true:["failed","blocked"].includes(refreshAttempt?.attempt?.state)?false:null)}
      {Row("Players in the record",cacheMeta?String(cacheMeta.players):"—")}
      {Row("Players with an Overall grade",String(graded))}
      {Row("Players with 5+ match logs",String(withLog))}
      {Row("Players with a market estimate",String(withMV))}
      {cacheMeta?.coverageRevisionAt&&Row("Grading data revised",fmtETTime(cacheMeta.coverageRevisionAt))}
      {cacheMeta?.salaryGuide?.asOf&&Row("MLSPA salary guide date",cacheMeta.salaryGuide.asOf)}
      {!isArchive&&Row("Players with multi-club Opta totals",String(players.filter(p=>p.optaClubCount>1&&p.rated).length))}
      {Row("Flagged departed",String(departed))}
      {Row("Clubs graded",clubsInTable.size?gradedClubs+" / "+clubsInTable.size:"—")}
      {Row("Sources on last run",cacheMeta&&cacheMeta.sources&&cacheMeta.sources.length?cacheMeta.sources.join(" · "):"—",null)}
      {!isArchive&&cacheMeta&&Row("ESPN player boxscores",espnCoverage.label,espnCoverage.status==="ok")}
      {steps&&Object.entries(steps).map(([k,v])=>Row("Published snapshot · "+k,v+(k==="articles"&&pipeStatus.articleReasonLabel?" — "+pipeStatus.articleReasonLabel:""),v==="ok"))}
      {Row("Ranking snapshots on file",snaps.length?`${snaps.length} (since ${fmtET(snaps[0].date)})`:"none yet")}
      {Row("Next scheduled refresh",nextLabel)}
    </div>
    {P(<>The data update time describes what you’re seeing. The refresh attempt comes separately from GitHub Actions and can fail even when the published source checks are green. A passed workflow does not necessarily mean new data was published. If the attempt status is unavailable, the published data and its date stay visible.</>)}

    {H("How a grade is built","grade")}
    <GradeFlow isMobile={isMobile}/>
    {P(<><b>1. Rates, not totals.</b> Every counting stat is converted to a per-90 rate so a 1,200-minute player and a 2,400-minute player are judged on the same footing.</>)}
    {P(<><b>2. Shrinkage toward the league.</b> Small samples are pulled toward the league mean: {K("rate′ = (rate × n90 + mean × 8) / (n90 + 8)")}. A player with two games is mostly league-average until he proves otherwise; after twenty games the shrinkage barely registers. Players with zero or unrecorded minutes are not graded and do not enter ranking or team-grade pools.</>)}
    {P(<><b>3. Percentile ranks.</b> Each shrunk rate is ranked against every outfield player in the record (goalkeepers against goalkeepers), giving a percentile from 0 to 1. Sub-grades — Attack, Passing, Defense, Creativity, Carrying, and a Goals Added component — are weighted blends of those percentiles. Goals Added (from American Soccer Analysis) is converted to a per-90 rate before this step, expressed per 90 minutes, exactly like every other rate in the engine — not compared as a season-cumulative total.</>)}
    {P(<><b>4. A position-weighted composite.</b> The sub-grades are combined with weights that depend on position (table below). The composite is then measured against a <i>position reference point</i> rather than re-ranked: each position's reference is set so a complete performer at that position lands near the ceiling, which is what lets a centre-back and a striker both reach the high 90s. Position reference points are {K("FW 0.85 · MF 0.82 · DF 0.72 · GK 0.72")}.</>)}
    {P(<><b>5. The 0–99 scale.</b> Sub-grades map with {K("grade = (blend ÷ 0.85)^0.9 × 99")} and Overall with {K("grade = (composite ÷ reference)^0.9 × 99")}, both capped at 99. The exponent below 1 lifts the middle of the scale slightly, so the league median lands in the low 70s rather than at 50. The grade range depends on the measured pool and the inputs available in that season. Grades are recomputed from scratch on every update, so they can move even when a player doesn't play — the pool moved.</>)}
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button onClick={onGrading} style={{background:"none",border:`1px solid ${T.border}`,padding:"6px 12px",cursor:"pointer",fontFamily:T.sans,fontWeight:600,fontSize:12,color:T.accent,borderRadius:0}}>Open the sub-grade definitions</button><button onClick={()=>onTab("players")} style={{background:"none",border:`1px solid ${T.border}`,padding:"6px 12px",cursor:"pointer",fontFamily:T.sans,fontWeight:600,fontSize:12,color:T.textDim,borderRadius:0}}>See the grades {"→"}</button></div>

    {H("Position weights","weights")}
    {W([["Forward",.30,.20,.25,.10,.10,.05],["Midfielder",.15,.20,.20,.10,.20,.15],["Defender",.05,.10,.25,.10,.20,.30]])}
    {P(<>Forwards are judged first on attacking output and creation; defenders on defensive actions and their Goals Added; midfielders on a balanced mix with passing and creativity carrying the most weight. Goals Added (from American Soccer Analysis) is the one component every position shares because it values actions by how much they change scoring probability, whoever performs them.</>)}

    {H("Goalkeepers","gk")}
    {P(<>Keepers are compared with other keepers. The MLS-advanced treatment uses verified Opta save efficiency, saves per 90 and clean-sheet rate for shot-stopping. The box-score fallback uses saves per 90 and clean-sheet rate where recorded, not save percentage. If no shot-stopping input is verified, there is no keeper Overall grade. Recorded distribution and defensive sub-grades can still appear.</>)}
    {P(<><b>This record:</b> {players.filter(p=>p.gkBasis==="advanced"&&p.rated).length} advanced keeper grades, {players.filter(p=>p.gkBasis==="box-score"&&p.rated).length} box-score keeper grades, and {players.filter(p=>p.gkBasis==="reduced"&&p.mins>0).length} keepers without an Overall grade because the record lacks shot-stopping inputs.</>)}

    {H("Team grade, points table, power rank","team")}
    {P(<>These are three different questions and the site keeps them apart on purpose.</>)}
    {P(<><b>Team grade</b> is the minutes-weighted average of the roster's Overall grades (departed and unrated players excluded). It measures current roster strength from each player’s full-season grade, not results or historic lineups. Club goals come from the league table, including opponent own goals. Club primary assists and scoring leaders use verified MLS club stints, including contributions from transferred and departed players. Historic club splits are shown only where verified.</>)}
    {P(<><b>The table</b> is the official standings: points, goal difference, goals for. It measures results, whoever produced them.</>)}
    {/* 6C.1: the Power Rankings card already changes its basis when a season carries no fixture list.
        This page described the current-season formula unconditionally and called the result "right
        now", which is false under an archive season — nothing there is happening now, and the
        recent-form term is not part of the number at all. */}
    {isArchive
      ? P(<><b>Power rank</b> blends the two: {K("62.5% points share + 37.5% team grade")}. The {season} archive carries no fixture-level data, so the recent-form term is omitted rather than filled with a neutral estimate, and the remaining weights are renormalised. It is the Index's season-level blend of results and roster grade for that archive {"\u2014"} not a reading of form.</>)
      : P(<><b>Power rank</b> blends the two with recent form: {K("50% points share + 30% team grade + 20% last-five form")}. If recent form is unavailable, the remaining weights are 62.5% points share and 37.5% team grade. Club filters do not change the league-wide power ranks. During the regular season, this is a view of who is strongest right now; afterward it shows the last verified regular-season record. Fixture difficulty averages those same opponent Power scores across up to five confirmed upcoming regular-season games. If an opponent has no Power score, the schedule average is withheld.</>)}
    {P(<>They disagree often, and that is information: a club with the best grade and a mid-table record is underperforming its talent, or its best players are missing. The front page labels its lead as a <b>Team Grade Leader</b> for exactly this reason; the Power Rankings live on the Table tab. {isArchive?<>Movement arrows on the Table compare the power rank to that season{"\u2019"}s own points table; week-over-week movement is a current-season measure and is not claimed for an archive.</>:<>Movement arrows on the Table only show week-over-week change once a genuine prior snapshot exists ({snaps.length} on file); until then they compare against the points table and say so.</>}</>)}

    {H("Passing and carrying metrics","metric-coverage")}
    {isArchive
      ? P(<>The {season} archive used recorded SofaScore successful final-third passes and successful dribbles in the original grading calibration. Missing player rows cannot reliably be distinguished from zero in the old export, so those raw counts are not displayed. The archive does not report Opta Difficult Passes or Nutmegs.</>)
      : P(<>Difficult Passes and Nutmegs are season totals reported by MLS Official (Opta). Difficult Passes are the provider's own classification; they are not progressive passes or final-third passes. Nutmegs are not take-ons or progressive carries. Those other counts are unavailable and are not shown or estimated. Passing uses measured Difficult Passes when available. Carrying does not treat passes or nutmegs as counts of carries or take-ons. When a current keeper lacks the advanced distribution inputs, only verified completion is used. Observed passing can come from ASA or Opta; expected completion is never inferred from observed completion.</>)}

    {H("Match ratings & form","form")}
    {P(<>Player pages show a rating for each match. This is a <b>box-score production proxy</b>, not the Index grade: recorded goals, assists, shots, discipline and verified MLS match minutes. Missing minutes are never estimated or used for a time bonus. Logs record the club at the time of the match; if their goal counts contradict the verified season record, the player’s form is withheld until reconciled. Form reflects recorded appearances only. For defenders and keepers with at least 60 minutes, the recorded team score is used as a proxy for clean sheets and goals conceded; this term is skipped when the relevant score is missing. It exists to show direction — form panels, Risers &amp; Fallers, Team of the Week — and the same function feeds every one of those, so a player's form means the same thing everywhere. Match previews add a clearly labelled <i>projection</i> built from the grade gap, points per game and a fixed home-advantage term; it is boxed and marked as an estimate, and it is not a measurement.</>)}

    {H("Articles","articles")}
    {P(<>Front-page briefs use confirmed results and recorded statistics. Claude can review the copy against those facts, but it cannot add claims or put a draft on the site. If the review is unavailable, the verified briefs still run. Briefs expire after seven days.</>)}

    {H("Sources","sources")}
    {P(<><b>ESPN</b> — rosters, standings, schedule, supplementary regular-season box scores, headshots and club logos. <b>American Soccer Analysis</b> — expected goals and assists, Goals Added (including dribbling value), expected passing, and the fallback for regular-season goals and primary assists. When available, ASA season minutes include stoppage time. That denominator is used for per-90 rates and can differ from MLS normalized minutes. Verified MLS season minutes are used when ASA minutes are unavailable. If neither is available, the player keeps their profile but is not graded. <b>MLS Official (Opta)</b> — regular-season match minutes and box scores, goals and primary assists, chances created, key passes, aerials, clearances, pressures, difficult passes, nutmegs, goalkeeper save quality and distribution. <b>MLS Players Association</b> — the salary guide. <b>Transfermarkt</b> — community-dataset estimates matched by player and club, shown in approximate USD. A valuation date is the original source date, not when the file was downloaded. Estimates without a verified date are labeled undated. Bargain and value-efficiency rankings only use valuations less than 30 days old. Current-season shots and shots on target use verified MLS season totals or complete MLS match logs when available. Other sources are labeled and can count attempts differently. Season assist totals on the Index count primary assists only. MLS headline totals can include secondary assists.</>)}
    {P(<>The Index is independent and not affiliated with Major League Soccer, its clubs, or any data provider.</>)}

    {H("Update schedule","schedule")}
    {P(<>During the active feed window, refreshes run <b>Sunday, Wednesday, Thursday and Saturday at 11:00 UTC</b>. The updater checks the new player data, match evidence, salaries and club stints against verified records before publishing. The table, match history, rankings, previews and Ask USFI must agree with the season record. If required data is missing or inconsistent, the last verified snapshot stays live. Playoff scores update separately several times daily during the postseason; they are not live. Source dates can differ from the site update time. Next refresh: <b>{nextLabel}</b>.</>)}

    {H("Limitations","limits")}
    <ul style={{fontFamily:T.serif,fontSize:15,lineHeight:1.65,color:T.text,paddingLeft:22,margin:"0 0 12px"}}>
      <li>Grades are relative and the scale is 0–99. A 75 is a 75 against this season's pool, not an absolute standard, and the pool moves every update.</li>
      <li>Low-minute players are shrunk hard toward the mean; their grades are placeholders until they play.</li>
      <li>Players under 450 minutes are marked <b>PROV</b> (provisional) wherever grades are shown. This is a display label only — they remain in the same comparison pool and percentile calculations as everyone else, so a provisional grade is directly comparable to a non-provisional one; the tag just flags that the sample behind it is still small.</li>
      <li>Match ratings are a proxy from box-score events. Off-ball work, positioning and errors that don't produce an event are invisible to them.</li>
      <li>A measured zero stays in the comparison pool; unavailable grading inputs do not. When an input is missing, the remaining measured weights are rescaled. Some fields in old archive exports are still difficult to distinguish from a recorded zero. Archive goalkeeper grades are withheld when shot-stopping evidence is missing.</li>
      <li>Opta counting stats for traded players combine verified club records. Rates without a verified denominator are left unavailable, not averaged across clubs. The current grading revision can change scores without a new match; week-over-week movement only uses snapshots from the same grading method.</li>
      <li>Market values cover most regular starters but not every squad player; ages come from roster feeds and may be approximate.</li>
      <li>Postponed and suspended fixtures stay on the schedule with their original date and are labelled as such.</li>
      <li>The projection on match previews does not use injuries, lineups, travel or odds.</li>
    </ul>
    <div style={{marginTop:24,padding:"12px 14px",border:`1px dashed ${T.border}`,fontFamily:T.serif,fontStyle:"italic",fontSize:13,color:T.textDim}}>Found a number that looks wrong? The fastest fix is a note with the player or club and the page it appears on so we can check the original row or calculation.</div>
  </div>;
}

