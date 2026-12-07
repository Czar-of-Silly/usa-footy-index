// pages/my-club.jsx — extracted verbatim from the former inline app (Phase 5.3). Do not edit behaviour here without tests.
import standingsOrder from "../analytics/standings.js";
import { computeForm } from "../analytics/form.mjs";
import { posGroupOf } from "../analytics/matchup.mjs";
import { CardButton, TeamBadge } from "../components/ui.jsx";
import { homePlayoffSlate, playoffScoreLine } from "../data/home-fixtures.mjs";
import { isUpcomingFixture } from "../data/scheduled-fixtures.mjs";
import { HomePlayoffSlate } from "./home-playoff-slate.jsx";
import { MLS_TEAMS } from "../data/teams.mjs";
import { T, gc } from "../theme.mjs";
import { useState } from "../ui/runtime.jsx";
import { fmtET, fmtETTime } from "../util/format.mjs";

// ─── MY CLUB (Phase 4d) ───────────────────────────────────────────────
export const MYCLUB_KEY="usfi:myClub";

export function readMyClub(){try{const v=localStorage.getItem(MYCLUB_KEY);return v&&MLS_TEAMS.some(t=>t.abbr===v)?v:null;}catch(e){return null;}}

export function writeMyClub(v){try{if(v)localStorage.setItem(MYCLUB_KEY,v);else localStorage.removeItem(MYCLUB_KEY);}catch(e){}}

export function MyClubPicker({value,onChange,compact,touch}){
  const teams=[...MLS_TEAMS].sort((a,b)=>a.name.localeCompare(b.name));
  return <select aria-label="My club" value={value||""} onChange={e=>onChange(e.target.value||null)} style={{padding:compact?"4px 10px":"6px 12px",background:value?T.ink:T.card,color:value?T.bg:T.ink,border:`1px solid ${T.border}`,borderRadius:0,fontSize:compact?12:12,fontFamily:T.sans,fontWeight:600,cursor:"pointer",maxWidth:"min(200px, 100%)",minHeight:touch?44:undefined}}>
    <option value="">My club{"\u2026"}</option>
    {teams.map(t=><option key={t.abbr} value={t.abbr}>{t.name}</option>)}
    {value&&<option value="">Clear my club</option>}
  </select>;
}

export function FollowClubCTA({onPick,isMobile}){
  const[open,setOpen]=useState(false);
  return <div style={{margin:"26px 0 4px",padding:isMobile?"14px 14px":"16px 20px",border:`1px solid ${T.border}`,borderTop:`3px solid ${T.ink}`,background:T.surface,display:"flex",alignItems:"center",justifyContent:"space-between",gap:14,flexWrap:"wrap"}}>
    <div style={{minWidth:0,flex:"1 1 320px"}}>
      <div style={{fontFamily:T.mono,fontSize:11,fontWeight:700,letterSpacing:"0.2em",textTransform:"uppercase",color:T.accent}}>My club</div>
      <div style={{fontFamily:T.display,fontWeight:700,fontSize:isMobile?20:24,color:T.ink,lineHeight:1.1,marginTop:4}}>Follow your club</div>
      <div style={{fontFamily:T.serif,fontStyle:"italic",fontSize:14,color:T.textDim,marginTop:4}}>Its next match, form, best players and movers, right here on the front page. Remembered on this device only.</div>
    </div>
    {open?<MyClubPicker value={null} onChange={v=>{if(v)onPick(v);}}/>:<button onClick={()=>setOpen(true)} style={{background:T.ink,border:"none",color:T.bg,padding:"10px 18px",cursor:"pointer",fontFamily:T.sans,fontWeight:600,fontSize:13,letterSpacing:.3,borderRadius:0,whiteSpace:"nowrap"}}>Follow your club {"\u2192"}</button>}
  </div>;
}

export function MyClubDesk({abbr,teams,standings,players,logos,isMobile,onChange,onPlayer,onTeam,onMatchup,onCard,verifiedForm,playoffGames,powerRank,homeRegular}){
  const t=teams.find(x=>x.abbr===abbr)||MLS_TEAMS.find(x=>x.abbr===abbr);
  if(!t)return null;
  const s=standings.find(x=>x.team===abbr)||{};
  const tableRank=standingsOrder.standingsRankMap(standings).get(abbr)??null;
  const gradeRank=(()=>{const o=[...teams].filter(x=>x.overall!=null).sort((a,b)=>b.overall-a.overall).map(x=>x.abbr);const i=o.indexOf(abbr);return i<0?null:i+1;})();
  const now=Date.now();
  const next=homeRegular?.clubNext??null;
  const recent=[...(homeRegular?.clubLatest??[])].reverse();
  const last=recent.at(-1);
  const res=verifiedForm?.results??recent.map(m=>{const gf=m.home===abbr?m.homeScore:m.awayScore,ga=m.home===abbr?m.awayScore:m.homeScore;return gf>ga?"W":gf===ga?"D":"L";});
  const playoffs=homePlayoffSlate(playoffGames,{club:abbr,now,limit:1});
  const hasPlayoffs=!!(playoffs.upcoming.length||playoffs.latest.length);
  const squad=players.filter(p=>p.team===abbr&&!p.departed&&p.rosterConfirmed!==false);
  const best=squad.filter(p=>p.rated!==false&&p.overall!=null).sort((a,b)=>b.overall-a.overall).slice(0,5);
  const withForm=squad.filter(p=>p.matchGoalCoverage?.status!=="conflict").map(p=>({p,log:p.matchLog?.filter(m=>m.club===abbr)??[]})).filter(x=>x.log.length>=5).map(({p,log})=>{const f=computeForm(log,p.position);return{p,d:f&&f.delta!=null?Math.round(f.delta*10)/10:null,last:f?Math.round(f.last5Avg):null};}).filter(x=>x.d!=null);
  const risers=[...withForm].filter(x=>x.d>0).sort((a,b)=>b.d-a.d).slice(0,3),fallers=[...withForm].filter(x=>x.d<0).sort((a,b)=>a.d-b.d).slice(0,3);
  const gone=(t.former??[]).slice(0,6);
  const opp=next?(next.home===abbr?next.away:next.home):null;const oppT=opp?(teams.find(x=>x.abbr===opp)||MLS_TEAMS.find(x=>x.abbr===opp)):null;
  const head=(txt)=><div style={{fontFamily:T.mono,fontSize:11.5,fontWeight:700,letterSpacing:"0.2em",textTransform:"uppercase",color:T.bg,background:T.ink,padding:"6px 10px 5px",marginBottom:10}}>{txt}</div>;
  const row=(k,left,right,onClick)=><div key={k} onClick={onClick} className={onClick?"rh":undefined} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"6px 2px",borderBottom:`1px dotted ${T.borderLt}`,fontFamily:T.mono,fontSize:11.5,cursor:onClick?"pointer":"default"}}>{left}{right}</div>;
  const stat=(v,l)=><div style={{textAlign:"center",minWidth:64}}><div style={{fontFamily:T.display,fontWeight:900,fontSize:22,lineHeight:1,color:T.ink}}>{v==null?"\u2014":v}</div><div style={{fontFamily:T.mono,fontSize:10,letterSpacing:1.2,color:T.textMute,marginTop:4,textTransform:"uppercase"}}>{l}</div></div>;
  return <section aria-label={"My club: "+t.name} style={{margin:"26px 0 4px",border:`1px solid ${T.border}`,background:T.surface}}>
    <div style={{display:"flex",alignItems:"center",gap:14,padding:isMobile?"12px 12px":"14px 18px",borderBottom:`2px solid ${T.ink}`,flexWrap:"wrap"}}>
      <div onClick={()=>onTeam(abbr)} style={{display:"flex",alignItems:"center",gap:12,cursor:"pointer",minWidth:0,flex:"1 1 260px"}}>
        <TeamBadge abbr={abbr} size={isMobile?40:52} logo={logos[abbr]}/>
        <div style={{minWidth:0}}>
          <div style={{fontFamily:T.mono,fontSize:11,fontWeight:700,letterSpacing:"0.2em",textTransform:"uppercase",color:T.accent}}>My club</div>
          <div style={{fontFamily:T.display,fontWeight:700,fontSize:isMobile?20:24,color:T.ink,lineHeight:1.1,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{t.name}</div>
          <div style={{fontFamily:T.mono,fontSize:12,color:T.textDim,marginTop:2}}>{s.w!=null?`${s.w}-${s.d}-${s.l} \u00b7 ${s.pts} pts`:""}{t.conf?` \u00b7 ${t.conf}`:""}</div>
        </div>
      </div>
      <div style={{display:"flex",gap:isMobile?10:18,alignItems:"center",flexWrap:"wrap"}}>
        {t.overall!=null&&<div style={{textAlign:"center"}}><div style={{fontFamily:T.display,fontWeight:900,fontSize:26,lineHeight:1,color:gc(t.overall)}}>{Math.round(t.overall)}</div><div style={{fontFamily:T.mono,fontSize:10,letterSpacing:1.2,color:T.textMute,marginTop:4}}>TEAM GRADE</div></div>}
        {stat(tableRank?"#"+tableRank:null,"on points")}
        {stat(gradeRank?"#"+gradeRank:null,"team grade")}
        {stat(powerRank?"#"+powerRank:null,"power rank")}
      </div>
      <div style={{marginLeft:"auto",display:"flex",gap:8,alignItems:"center"}}><MyClubPicker value={abbr} onChange={onChange} compact touch={isMobile}/></div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1.1fr 1fr 1fr",gap:isMobile?18:24,padding:isMobile?"14px 12px":"16px 18px"}}>
      <div>
        {head(next?"Next regular-season match":hasPlayoffs?"MLS Cup Playoffs":last?"Latest regular-season result":"Regular-season fixtures")}
        {next?<div>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}><TeamBadge abbr={opp} size={34} logo={logos[opp]}/><div><div style={{fontFamily:T.serif,fontWeight:700,fontSize:15,color:T.ink}}>{next.home===abbr?"vs ":"at "}{oppT?oppT.name:opp}</div><div style={{fontFamily:T.mono,fontSize:12,color:T.textDim}}>{fmtETTime(next.date)}{oppT&&oppT.overall!=null?` \u00b7 grade ${Math.round(oppT.overall)}`:""}</div></div></div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button onClick={()=>onMatchup(next.home,next.away)} style={{background:T.ink,border:"none",color:T.bg,padding:"6px 12px",cursor:"pointer",fontFamily:T.sans,fontWeight:600,fontSize:12,borderRadius:0}}>Match preview {"\u2192"}</button><CardButton small label="Preview card" onClick={()=>onCard(next)}/></div>
        </div>:hasPlayoffs?<HomePlayoffSlate games={playoffGames} club={abbr} limit={1}/>:last?<div style={{fontFamily:T.mono,fontSize:13,color:T.ink}}>{playoffScoreLine(last)} · {fmtET(last.date)}</div>:<div style={{fontFamily:T.serif,fontStyle:"italic",fontSize:13,color:T.textDim}}>No upcoming regular-season fixture on the schedule.</div>}
        <div style={{marginTop:14}}><div style={{fontFamily:T.mono,fontSize:11,letterSpacing:1.2,color:T.textMute,marginBottom:6}}>{res.length?`REGULAR-SEASON FORM · LAST ${res.length}`:"REGULAR-SEASON FORM"}</div>
          <div style={{display:"flex",gap:4,alignItems:"center"}}>{res.length?res.map((r,i)=><span key={i} aria-label={r==="W"?"Win":r==="D"?"Draw":"Loss"} title={!verifiedForm&&recent[i]?recent[i].home+" "+recent[i].homeScore+"–"+recent[i].awayScore+" "+recent[i].away:undefined} style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:22,height:22,fontFamily:T.mono,fontWeight:700,fontSize:12,color:T.bg,background:r==="W"?T.green:r==="D"?T.textDim:T.red}}>{r}</span>):<span style={{fontFamily:T.serif,fontStyle:"italic",fontSize:12,color:T.textMute}}>Verified regular-season form unavailable</span>}</div></div>
      </div>
      <div>
        {head("Best players")}
        {best.map(p=>row(p.id,<span style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}><span style={{fontFamily:T.display,fontWeight:900,fontSize:16,color:gc(p.overall),width:26}}>{Math.round(p.overall)}</span><span style={{fontFamily:T.serif,fontWeight:600,fontSize:13,color:T.ink,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{p.name}</span>{(p.mins||0)<450&&<span title="Provisional — under 450 minutes played" style={{fontSize:10,fontFamily:T.sans,fontWeight:700,color:T.textMute,background:`${T.textMute}15`,padding:"1px 5px",borderRadius:0,letterSpacing:.5,flexShrink:0,marginLeft:4}}>PROV</span>}</span>,<span style={{color:T.textMute,fontSize:11.5,flexShrink:0}}>{posGroupOf(p)}</span>,()=>onPlayer(p)))}
        {!best.length&&<div style={{fontFamily:T.serif,fontStyle:"italic",fontSize:12,color:T.textMute}}>No graded players yet.</div>}
      </div>
      <div>
        {head("Risers & fallers")}
        {risers.map(x=>row("r"+x.p.id,<span style={{fontFamily:T.serif,fontWeight:600,fontSize:13,color:T.ink,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{"\u25b2"} {x.p.name}</span>,<span style={{color:T.green,fontWeight:700,flexShrink:0}}>+{x.d}</span>,()=>onPlayer(x.p)))}
        {fallers.map(x=>row("f"+x.p.id,<span style={{fontFamily:T.serif,fontWeight:600,fontSize:13,color:T.ink,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{"\u25bc"} {x.p.name}</span>,<span style={{color:T.red,fontWeight:700,flexShrink:0}}>{x.d}</span>,()=>onPlayer(x.p)))}
        {!risers.length&&!fallers.length&&<div style={{fontFamily:T.serif,fontStyle:"italic",fontSize:12,color:T.textMute}}>Form movement appears after five games.</div>}
        {gone.length>0&&<div style={{marginTop:12}}><div style={{fontFamily:T.mono,fontSize:11,letterSpacing:1.2,color:T.textMute,marginBottom:4}}>FORMER PLAYERS THIS SEASON</div><div style={{fontFamily:T.serif,fontSize:12,color:T.textDim,lineHeight:1.5}}>{gone.map(p=>p.name).join(" \u00b7 ")}</div></div>}
      </div>
    </div>
  </section>;
}


// A short mobile entry point; the full desk remains available on demand.
export function MobileMyClub({ abbr, homeRegular, playoffGames, playoffFeedReady = true, verifiedFixtures, updates, logos, onPick, children }) {
  const [open,setOpen] = useState(false);
  const [failedLogo,setFailedLogo] = useState(null);
  const crest = logos?.[abbr];
  const club = MLS_TEAMS.find(t => t.abbr === abbr);
  const frame = {margin:"8px 0 10px",border:`1px solid ${T.border}`,borderTop:`2px solid ${T.ink}`,background:T.surface};
  if (!club) return <section aria-label="My Club" style={{...frame,padding:"8px 10px"}}>
    <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:"4px 8px"}}>
      <div style={{minWidth:0}}><h2 style={{fontFamily:T.display,fontWeight:700,fontSize:18,color:T.ink}}>My Club</h2><p style={{fontFamily:T.sans,fontSize:12,color:T.textDim,marginTop:2}}>Your club’s scores and next match.</p></div>
      {open?<MyClubPicker touch value={null} onChange={v=>{if(v)onPick(v);}}/>:<button type="button" onClick={()=>setOpen(true)} style={{minHeight:44,padding:"0 9px",background:T.ink,color:T.bg,border:0,fontFamily:T.sans,fontSize:12,fontWeight:700,cursor:"pointer"}}>Follow your club</button>}
    </div>
  </section>;
  const now = Date.now();
  const clubGame = game => !!game?.id && game.home !== game.away &&
    (game.home === abbr || game.away === abbr) &&
    MLS_TEAMS.some(t => t.abbr === game.home) && MLS_TEAMS.some(t => t.abbr === game.away);
  const playoff = homePlayoffSlate((playoffGames ?? []).filter(clubGame),{club:abbr,now,limit:Infinity});
  const byDate = (a,b)=>Date.parse(a.game.date)-Date.parse(b.game.date) || String(a.game.id).localeCompare(String(b.game.id));
  const verifiedFinal = game => clubGame(game) && game.completed === true && Date.parse(game.date) <= now &&
    [game.homeScore,game.awayScore].every(score=>Number.isSafeInteger(score)&&score>=0);
  const withPhase = (game,phase)=>game?{game,phase}:null;
  const candidates = (regular,postseason)=>[withPhase(regular,"regular-season"),withPhase(postseason,"playoff")].filter(Boolean);
  const leagueNext = clubGame(homeRegular?.clubNext) && isUpcomingFixture(homeRegular.clubNext,now) ? homeRegular.clubNext : null;
  const next = verifiedFixtures ? verifiedFixtures.next : candidates(leagueNext,playoff.upcoming.find(game=>isUpcomingFixture(game,now))).sort(byDate)[0];
  const last = verifiedFixtures ? verifiedFixtures.last : candidates(homeRegular?.clubLatest?.find(verifiedFinal),playoff.latest.find(verifiedFinal)).sort((a,b)=>byDate(b,a))[0];
  const label = {fontFamily:T.mono,fontWeight:700,fontSize:11,letterSpacing:".035em",color:T.accent,display:"block",lineHeight:1.25};
  const facts = {fontFamily:T.sans,fontSize:12,lineHeight:1.35,color:T.textDim,minWidth:0,overflowWrap:"anywhere",padding:"7px 9px 8px"};
  const value = text => <strong style={{display:"block",fontSize:13,color:T.ink,marginTop:2}}>{text}</strong>;
  return <section aria-label={"My club: "+club.name} style={frame}>
    <div style={{display:"grid",gridTemplateColumns:"auto minmax(0,1fr) auto",alignItems:"center",gap:7,padding:"3px 6px 3px 9px"}}>
      <span aria-hidden="true">{crest&&failedLogo!==crest
        ? <img src={crest} width={32} height={32} alt="" style={{display:"block",objectFit:"contain",mixBlendMode:"multiply"}} onError={()=>setFailedLogo(crest)}/>
        : <TeamBadge abbr={abbr} size={32}/>}</span>
      <div style={{minWidth:0,overflowWrap:"anywhere"}}>
        <p style={label}>MY CLUB</p>
        <h2 style={{fontFamily:T.display,fontSize:17,lineHeight:1.15,color:T.ink}}>{club.name}</h2>
      </div>
      <button type="button" aria-expanded={open} aria-controls="home-my-club-details" onClick={()=>setOpen(v=>!v)} style={{minHeight:44,minWidth:44,padding:"0 7px",background:"none",color:T.ink,border:0,cursor:"pointer",fontFamily:T.sans,fontSize:12,fontWeight:700}}>{open?"Hide":"Details"}</button>
    </div>
    <div style={{display:"grid",gridTemplateColumns:last||next?"repeat(2,minmax(0,1fr))":"minmax(0,1fr)",borderTop:`1px solid ${T.borderLt}`}}>
      {last||next ? <>
        <div style={facts}>
          {last?<><span style={label}>{`Last ${last.phase} result`}</span>
            {value(playoffScoreLine(last.game))}<time dateTime={last.game.date}>{fmtET(last.game.date)}</time></>
            :<><span style={label}>Latest result</span><p>No verified result yet</p></>}
        </div>
        <div style={{...facts,borderLeft:`1px solid ${T.borderLt}`}}>
          {next?<><span style={label}>{`Next ${next.phase} match`}</span>
            {value(`${next.game.home} vs ${next.game.away}`)}<time dateTime={next.game.date}>{fmtETTime(next.game.date)}</time></>
            :<><span style={label}>Next match</span><p>{playoffFeedReady?"No confirmed kickoff":"No verified kickoff yet"}</p></>}
        </div>
      </> : <p style={facts}>{playoffFeedReady?"No confirmed match on the schedule":"No verified match to show yet"}</p>}
    </div>
    {updates}
    <div id="home-my-club-details" className="home-club-details" hidden={!open}>
      {open&&<div style={{overflow:"clip"}}>{children}</div>}
    </div>
  </section>;
}
