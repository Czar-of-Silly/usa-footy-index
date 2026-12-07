import { TeamBadge } from "../components/ui.jsx";
import { T } from "../theme.mjs";

export function FixtureDifficulty({ rows, isMobile, teamLogos = {} }) {
  if (!rows.length) return null;
  const color = n => n === null ? T.textMute : n >= 75 ? T.red : n >= 60 ? T.accent : n >= 45 ? T.textDim : T.green;
  const withheld = rows.filter(row=>row.score===null).length;
  return <section aria-labelledby="fixture-difficulty-heading" style={{marginTop:24}}>
    <h3 id="fixture-difficulty-heading" style={{fontFamily:T.display,fontWeight:700,fontSize:20,color:T.ink,marginBottom:4}}>Fixture Difficulty</h3>
    <p style={{fontSize:12,color:T.textMute,fontFamily:T.sans,marginBottom:14}}>Average opponent Power score across up to five confirmed upcoming regular-season matches. Higher means harder. An average is withheld if any opponent is unrated.</p>
    <div style={{background:T.surface,border:`1px solid ${T.border}`,overflow:"hidden"}}>
      {rows.slice(0,isMobile?10:15).map(row=><div key={row.team} data-fixture-club={row.team} style={{display:"flex",alignItems:"center",gap:8,padding:isMobile?"8px 7px":"8px 14px",borderBottom:`1px dotted ${T.borderLt}`}}>
        <div style={{fontFamily:T.serif,fontWeight:700,fontSize:13,color:row.rank!==null&&row.rank<=3?T.accent:T.textMute,width:22,flexShrink:0,textAlign:"center"}}>{row.rank??"—"}</div>
        <TeamBadge abbr={row.team} size={24} logo={teamLogos[row.team]}/>
        <div style={{fontFamily:T.serif,fontWeight:700,fontSize:13,color:T.ink,width:35,flexShrink:0}}>{row.team}</div>
        <div style={{flex:1,minWidth:0,display:"flex",gap:isMobile?2:3}}>
          {row.games.map(game=><div key={game.id} title={game.power===null?game.opponent+" · Power score unavailable":game.opponent+" · Power score "+game.power}
            style={{flex:1,minWidth:0,textAlign:"center",padding:isMobile?"4px 0":"4px 2px",background:`${color(game.power)}12`,border:`1px solid ${color(game.power)}25`}}>
            <div style={{fontSize:isMobile?9:10,fontFamily:T.mono,fontWeight:700,color:color(game.power)}}>{game.opponent}</div>
            <div style={{fontSize:10,color:T.textMute}}>{game.venue}</div>
          </div>)}
        </div>
        <div aria-label={row.score===null?"Average unavailable":"Average opponent Power score "+Math.round(row.score)} data-average-power={row.score===null?"unavailable":Math.round(row.score)}
          style={{fontFamily:T.mono,fontWeight:700,fontSize:13,color:color(row.score),width:30,flexShrink:0,textAlign:"right"}}>{row.score===null?"—":Math.round(row.score)}</div>
      </div>)}
    </div>
    {withheld>0&&<p style={{fontSize:12,color:T.textMute,fontFamily:T.sans,marginTop:8}}>{withheld===1?"1 club is":withheld+" clubs are"} unranked because not every listed opponent has a Power score.</p>}
  </section>;
}
