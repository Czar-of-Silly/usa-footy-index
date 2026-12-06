import { homePlayoffSlate, playoffScoreLine } from "../data/home-fixtures.mjs";
import { T } from "../theme.mjs";
import { fmtETTime } from "../util/format.mjs";

export function HomePlayoffSlate({games, club, limit}) {
  const {upcoming, latest}=homePlayoffSlate(games,{club,limit});
  if (!upcoming.length && !latest.length) return null;
  const rows=(title,fixtures)=><div style={{marginBottom:10}}>
    <div style={{fontFamily:T.mono,fontSize:11,fontWeight:700,textTransform:"uppercase",color:T.accent,marginBottom:4}}>{title}</div>
    {fixtures.map(g=><div key={g.id} style={{display:"flex",flexWrap:"wrap",justifyContent:"space-between",gap:"2px 10px",padding:"5px 0",borderBottom:`1px dotted ${T.borderLt}`,fontFamily:T.sans,fontSize:13}}>
      <span>{playoffScoreLine(g)}</span>
      <span style={{fontFamily:T.mono,fontSize:11,color:T.textDim}}>{fmtETTime(g.date)} · {g.completed?"Final":g.inProgress?"In progress":"Scheduled"}</span>
    </div>)}
  </div>;
  return <section aria-label={club?"Club playoff fixtures and results":"MLS Cup Playoff fixtures and results"} style={{marginTop:8}}>
    {upcoming.length>0&&rows("Upcoming playoffs",upcoming)}
    {latest.length>0&&rows("Latest playoff results",latest)}
    <a href="/playoffs" style={{color:T.accent,fontFamily:T.sans,fontSize:13,fontWeight:700}}>See all playoff fixtures and results →</a>
  </section>;
}
