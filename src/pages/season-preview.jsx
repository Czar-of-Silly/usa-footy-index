import { MLS_TEAMS } from "../data/teams.mjs";
import { PUBLISHED_SEASONS, UPCOMING_SEASONS, seasonConfig } from "../season/catalog.js";
import { Select } from "../components/ui.jsx";
import { T } from "../theme.mjs";
import { useEffect, useState } from "../ui/runtime.jsx";
import { fixturesForClub, sprintFixtures } from "../ui/sprint-preview.mjs";
import { fmtET } from "../util/format.mjs";

const CLUB_NAMES = Object.fromEntries(MLS_TEAMS.map(club => [club.abbr, club.name]));

const upcoming = UPCOMING_SEASONS.filter(id => !PUBLISHED_SEASONS.includes(id)).map(seasonConfig).filter(Boolean);
export const hasSeasonPreview = upcoming.length > 0;

function SprintSchedule({ preferredClub }) {
  const [schedule, setSchedule] = useState(null);
  const [club, setClub] = useState(preferredClub||"CLB");
  useEffect(()=>{
    let cancelled = false;
    fetch("/data/sprint-schedule.json").then(r=>r.ok?r.json():null)
      .then(payload=>{if(!cancelled)setSchedule(sprintFixtures(payload));})
      .catch(()=>{if(!cancelled)setSchedule([]);});
    return ()=>{cancelled=true;};
  },[]);
  const teams = schedule ? [...new Set(schedule.flatMap(f=>[f.home,f.away]))]
    .map(abbr=>[abbr,CLUB_NAMES[abbr]||abbr]).sort((a,b)=>a[1].localeCompare(b[1])) : [];
  const selection = teams.some(([abbr])=>club===abbr) ? club : teams[0]?.[0];
  const fixtures = schedule ? fixturesForClub(schedule,selection) : [];
  if(!schedule) return <p role="status">Loading the Sprint schedule…</p>;
  if(!schedule.length) return <p role="status">The Sprint schedule is unavailable right now.</p>;
  return <div id="sprint-fixture-panel" style={{marginTop:10}}>
    <Select label="Sprint club" value={selection} onChange={setClub} options={teams} width={205}/>
    <p style={{margin:"8px 0",color:T.textMute}}>{fixtures.length} scheduled matches. Dates may change.</p>
    <ul aria-label={`${CLUB_NAMES[selection]||selection} Sprint fixtures`} style={{listStyle:"none",padding:0,margin:0,display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,240px),1fr))",gap:5}}>
      {fixtures.map(f=>{
        const home=f.home===selection;
        const opp=home?f.away:f.home;
        return <li key={f.id} style={{display:"flex",alignItems:"baseline",gap:8,padding:"5px 7px",borderBottom:`1px solid ${T.borderLt}`}}>
          <time dateTime={f.date} style={{minWidth:58,color:T.textMute}}>{fmtET(f.date,{month:"short",day:"numeric"})}</time>
          <span>{home?"vs. ":"at "}{CLUB_NAMES[opp]||opp}</span>
        </li>;
      })}
    </ul>
  </div>;
}

export function SeasonPreview({ open, onToggle, focusRef, preferredClub }) {
  const [showFixtures,setShowFixtures] = useState(false);
  if (!upcoming.length) return null;
  return <section aria-label="Upcoming MLS season formats" style={{marginBottom:20,padding:"12px 16px",background:T.surface,border:`1px solid ${T.border}`}}>
    <button type="button" ref={focusRef} aria-expanded={open} aria-controls="season-format-panel"
      onClick={onToggle} style={{display:"block",padding:0,cursor:"pointer",border:0,background:"none",textAlign:"left",fontFamily:T.serif,fontWeight:700,fontSize:18,color:T.ink}}>
      {open?"▾":"▸"} Upcoming MLS season formats
    </button>
    {open&&<div id="season-format-panel" style={{marginTop:10,fontFamily:T.sans,color:T.textDim,fontSize:13,lineHeight:1.5}}>
      <p style={{margin:"0 0 12px"}}>Format preview only. These seasons will appear in the season selector when standings and player data are available.</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,225px),1fr))",gap:12}}>
        {upcoming.map(cfg=><article key={cfg.id} style={{background:T.card,border:`1px solid ${T.borderLt}`,padding:12}}>
          <h3 style={{fontFamily:T.serif,fontSize:18,margin:"0 0 4px",color:T.ink}}>{cfg.label}</h3>
          {cfg.window&&<div>{cfg.window}</div>}
          {cfg.regularSeasonMatches!=null&&<div>{cfg.regularSeasonMatches} regular-season matches per club</div>}
          <div>{cfg.table==="single-table"?"One league-wide table":"Eastern and Western conference standings"}</div>
          {cfg.divisions&&<div>{Object.keys(cfg.divisions).length} scheduling divisions</div>}
          {cfg.sourceUrl&&<a href={cfg.sourceUrl} style={{color:T.accent,fontWeight:600}}>MLS announcement</a>}
        </article>)}
      </div>
      {upcoming.some(cfg=>cfg.id==="2027-sprint")&&<div style={{marginTop:14}}>
        <button type="button" aria-expanded={showFixtures} onClick={()=>setShowFixtures(v=>!v)}
          style={{border:`1px solid ${T.border}`,background:T.card,color:T.ink,fontFamily:T.sans,fontWeight:600,padding:"6px 10px",cursor:"pointer"}}>
          {showFixtures?"Hide Sprint fixtures":"Browse 2027 Sprint fixtures"}
        </button>
        {showFixtures&&<SprintSchedule preferredClub={preferredClub}/>}
      </div>}
      {upcoming.filter(cfg=>cfg.divisions).map(cfg=><div key={cfg.id} style={{marginTop:16}}>
        <h3 style={{fontFamily:T.serif,fontSize:18,margin:"0 0 4px",color:T.ink}}>{cfg.label} division alignment</h3>
        <p style={{margin:"0 0 10px"}}>Each club plays 10 Division Series matches. Those fixtures alone determine the five division winners, each of whom qualifies for the playoffs. The next 11 clubs qualify through the overall table, which also sets the playoff seeds.</p>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,155px),1fr))",gap:8}}>
          {Object.entries(cfg.divisions).map(([division,teams])=><div key={division} style={{padding:10,borderTop:`2px solid ${T.border}`}}>
            <h4 style={{margin:0,fontSize:13,color:T.ink}}>{division}</h4>
            <ul style={{paddingLeft:16,margin:"6px 0 0"}}>{teams.map(team=><li key={team}>{CLUB_NAMES[team]||team}</li>)}</ul>
          </div>)}
        </div>
      </div>)}
    </div>}
  </section>;
}
