import { seasonLabel, withSeason } from "../analytics/archive.mjs";
import { PLAYOFF_FORMATS, ROUNDS, roundOneSeries } from "../data/playoffs.js";
import { TeamBadge } from "../components/ui.jsx";
import { MLS_TEAMS } from "../data/teams.mjs";
import { T } from "../theme.mjs";
import { fmtETTime } from "../util/format.mjs";
import { useEffect, useState } from "../ui/runtime.jsx";

const RESULTS_SEASON = 2026;
const SEASONS = [RESULTS_SEASON, "2027-sprint", "2027-28"];
const ROUND_ORDER = ["wild-card", "round-one", "semifinals", "finals", "cup"];
const name = abbr => MLS_TEAMS.find(t=>t.abbr===abbr)?.name || abbr;

export function PlayoffsView({logos, viewingSeason}) {
  if (viewingSeason === RESULTS_SEASON) return <PublishedPlayoffs logos={logos}/>;
  const label = seasonLabel(viewingSeason);
  return <section style={{maxWidth:1000,margin:"0 auto",color:T.ink}}>
    <div style={{fontFamily:T.mono,color:T.accent,fontSize:11,letterSpacing:".18em",fontWeight:700,textTransform:"uppercase"}}>USA Footy Index / Postseason</div>
    <h1 style={{fontFamily:T.display,fontSize:"clamp(29px, 5vw, 46px)",lineHeight:1.1,margin:"6px 0 8px"}}>{label} MLS Cup Playoffs</h1>
    <p style={{color:T.textDim,fontFamily:T.sans,fontSize:14,lineHeight:1.55}}>The Index doesn’t have verified playoff results for {label}.</p>
    <a href={withSeason("/playoffs", RESULTS_SEASON)} style={{color:T.accent,fontFamily:T.sans,fontWeight:700}}>View the {RESULTS_SEASON} MLS Cup Playoffs →</a>
  </section>;
}

function PublishedPlayoffs({logos}) {
  const [season, setSeason] = useState(RESULTS_SEASON);
  const [live, setLive] = useState(undefined);
  const [club, setClub] = useState("all");
  useEffect(()=>{
    let active=true;
    fetch(`/data/playoffs-${RESULTS_SEASON}.json`).then(res=>res.ok?res.json():null)
      .then(json=>{if(active)setLive(json?.season===RESULTS_SEASON && Array.isArray(json.games)?json.games:null);})
      .catch(()=>{if(active)setLive(null);});
    return ()=>{active=false;};
  },[]);
  const format=PLAYOFF_FORMATS[season];
  const games=season===RESULTS_SEASON?(live||[]):[];
  const clubs=[...new Set(games.flatMap(g=>[g.home,g.away]))].sort((a,b)=>name(a).localeCompare(name(b)));
  const visible=games.filter(g=>club==="all" || g.home===club || g.away===club);
  const infoStyle={color:T.textDim,fontFamily:T.sans,fontSize:14,lineHeight:1.55};
  const moduleStyle={border:`1px solid ${T.border}`,background:T.surface,padding:"12px 14px",marginBottom:8};
  function row(g, annotation) {
    const team=(abbr,score)=><div style={{display:"flex",alignItems:"center",gap:8,minWidth:0,fontWeight:g.winner===abbr?700:500}}>
      <TeamBadge abbr={abbr} size={24} logo={logos[abbr]}/>
      <span style={{flex:1,minWidth:0}}>{name(abbr)}</span><span style={{fontFamily:T.mono}}>{score??"–"}</span>
    </div>;
    const final=g.completed && g.winner;
    const pens=g.homePens!=null && g.awayPens!=null;
    return <div key={g.id} style={{padding:"10px 0",borderTop:`1px dotted ${T.borderLt}`}}>
      <div style={{fontFamily:T.mono,fontSize:11,color:T.textMute,marginBottom:7}}>{annotation?annotation+" · ":""}{fmtETTime(g.date)} · {final?"Final":g.status}</div>
      <div style={{display:"grid",gap:6,fontFamily:T.sans,color:T.ink}}>{team(g.home,g.homeScore)}{team(g.away,g.awayScore)}</div>
      {final&&<div style={{...infoStyle,fontSize:12,marginTop:6}}>{name(g.winner)} {pens?`wins ${Math.max(g.homePens,g.awayPens)}–${Math.min(g.homePens,g.awayPens)} on penalties`:g.round==="round-one"?"wins the match":g.round==="cup"?"wins MLS Cup":"advances"}.</div>}
    </div>;
  }
  return <section style={{maxWidth:1000,margin:"0 auto",color:T.ink}}>
    <div style={{fontFamily:T.mono,color:T.accent,fontSize:11,letterSpacing:".18em",fontWeight:700,textTransform:"uppercase"}}>USA Footy Index / Postseason</div>
    <h1 style={{fontFamily:T.display,fontSize:"clamp(29px, 5vw, 46px)",lineHeight:1.1,margin:"6px 0 8px"}}>MLS Cup Playoffs</h1>
    <p style={infoStyle}>Results by round, separate from regular-season standings, form and player grades.</p>
    <div role="group" aria-label="Playoff season" style={{display:"flex",gap:8,flexWrap:"wrap",margin:"14px 0"}}>
      {SEASONS.map(key=><button key={key} aria-pressed={season===key} onClick={()=>{setSeason(key);setClub("all");}}
        style={{border:`1px solid ${T.ink}`,background:season===key?T.ink:T.surface,color:season===key?T.bg:T.ink,padding:"7px 10px",minHeight:40,cursor:"pointer",fontFamily:T.sans,fontWeight:700}}>
        {key===RESULTS_SEASON?String(RESULTS_SEASON):PLAYOFF_FORMATS[key].label}
      </button>)}
    </div>
    <div style={moduleStyle}><strong style={{fontFamily:T.serif}}>{format.label}</strong><p style={{...infoStyle,margin:"4px 0"}}>{format.summary}</p>
      <a style={{color:T.accent,fontFamily:T.sans,fontSize:13}} href={format.url}>Official MLS format</a>
    </div>
    {season!==RESULTS_SEASON?<p style={infoStyle}>Format preview only. No teams, fixtures or ratings will be shown until the postseason field and data are verified.</p>:
      live===undefined?<p role="status" style={infoStyle}>Loading playoff results…</p>:!games.length?<p role="status" style={infoStyle}>Verified playoff fixtures are currently unavailable.</p>:<>
        <div style={{...infoStyle,margin:"16px 0",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          <label htmlFor="playoff-club">Filter by club</label>
          <select id="playoff-club" value={club} onChange={e=>setClub(e.target.value)} style={{minHeight:40,maxWidth:"100%",background:T.surface,color:T.ink,border:`1px solid ${T.border}`}}>
            <option value="all">All clubs</option>{clubs.map(abbr=><option key={abbr} value={abbr}>{name(abbr)}</option>)}
          </select>
        </div>
        {ROUND_ORDER.map(round=>{
          const roundGames=visible.filter(g=>g.round===round);
          if(!roundGames.length && club!=="all")return null;
          return <section key={round} style={{margin:"20px 0"}}>
            <h2 style={{fontFamily:T.display,fontSize:23,borderBottom:`2px solid ${T.ink}`,paddingBottom:5,marginBottom:8}}>{ROUNDS[round]}</h2>
            {!roundGames.length?<p style={infoStyle}>Matchups not yet available in the feed.</p>:
              (round==="cup"?[null]:["eastern","western"]).map(conf=>{
                const group=roundGames.filter(g=>g.conference===conf);
                return group.length>0&&<div key={conf||"cup"} style={moduleStyle}>
                  {conf&&<h3 style={{margin:"0 0 8px",fontSize:15,fontFamily:T.sans,textTransform:"capitalize"}}>{conf} Conference</h3>}
                  {round==="round-one"?roundOneSeries(group).map(s=><section key={s.key} style={{border:`1px solid ${T.borderLt}`,padding:"10px 10px 0",marginBottom:8}}>
                    <h4 style={{fontFamily:T.serif,margin:"0 0 4px",fontSize:16}}>{s.key.split("-").map(name).join(" vs. ")}</h4>
                    <div style={{...infoStyle,fontSize:12,marginBottom:6}}>{s.winner
                      ?`${name(s.winner)} wins series ${s.wins[s.winner]}–${Math.min(...Object.values(s.wins))}`
                      :`Series wins: ${Object.entries(s.wins).map(([abbr,w])=>`${abbr} ${w}`).join(" · ")}`}</div>
                    {s.games.map((g,i)=>row(g,"Game "+(i+1)))}
                  </section>):group.map(g=>row(g))}
                </div>;
              })}
          </section>;
        })}
        <p style={infoStyle}>Match scores and kickoff times from ESPN. All times Eastern.</p>
      </>}
  </section>;
}
