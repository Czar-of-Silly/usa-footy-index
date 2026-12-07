import { useEffect, useMemo, useState } from "../ui/runtime.jsx";
import { T } from "../theme.mjs";
import { fmtETTime } from "../util/format.mjs";
import { ShareActions } from "../components/share-actions.jsx";
import { cardFile, cardFrame, F_DISPLAY, F_MONO, F_SERIF, renderCard } from "../cards/share-cards.jsx";
import { publicShareUrl } from "../cards/social-share.mjs";
import { recapShareLine, weeklyPickRecaps } from "../data/weekly-pick-recap.mjs";

const nameOf=(names,code)=>(typeof names==="function"?names(code):names?.[code])||code;
const outcomeLabel=(p,choice,names)=>choice==="draw"?"Draw":nameOf(names,choice==="home"?p.home:p.away);
const countText=(n,item)=>n+" "+item+(n===1?"":"s");
const note={fontFamily:T.sans,fontSize:13,color:T.textDim,lineHeight:1.5,margin:"5px 0 0",overflowWrap:"anywhere"};

function recapCard(week) {
  return renderCard(x=>{
    const b=cardFrame(x,{kicker:"Opponent Scout · Personal record",title:"Weekly Pick Recap",sub:"Match week: "+week.label+" (ET)"});
    x.fillStyle=T.card;x.fillRect(b.x,b.y,b.w,206);
    x.fillStyle=T.accent;x.fillRect(b.x,b.y,6,206);
    x.fillStyle=T.textDim;x.font=`700 16px ${F_MONO}`;x.fillText("MY VERIFIED PICKS",b.x+30,b.y+48);
    x.fillStyle=T.ink;x.font=`900 72px ${F_DISPLAY}`;x.fillText(week.correct+" of "+week.settled+" correct",b.x+30,b.y+142);
    x.fillStyle=T.textDim;x.font=`400 22px ${F_SERIF}`;x.fillText("Only picks with verified results count.",b.x+30,b.y+184);
    x.font=`700 18px ${F_MONO}`;x.fillText("MAKE YOUR NEXT PICK ON USA FOOTY INDEX",b.x,b.y+272);
  });
}

export function WeeklyPickRecap({season,picks,verifiedFinals,now,teamNames,storageAvailable}) {
  const [weekKey,setWeekKey]=useState(null);
  useEffect(()=>{
    if(window.location.hash!=="#weekly-pick-recap") return;
    const raf=window.requestAnimationFrame(()=>document.getElementById("weekly-pick-recap")?.scrollIntoView());
    return ()=>window.cancelAnimationFrame(raf);
  },[]);
  const weeks=useMemo(()=>weeklyPickRecaps({season,picks,verifiedFinals,now}),[season,picks,verifiedFinals,now]);
  const group=weeks.find(w=>w.key===weekKey)||weeks.find(w=>w.settled)||weeks[0];
  const share=recapShareLine(group);
  const url=publicShareUrl("/opponent-scout?season="+encodeURIComponent(season)+"#weekly-pick-recap");

  return <section id="weekly-pick-recap" aria-labelledby="weekly-pick-recap-title" style={{
    scrollMarginTop:90,marginTop:15,paddingTop:12,minWidth:0,borderTop:`1px solid ${T.borderLt}`,
  }}>
    <h3 id="weekly-pick-recap-title" style={{font:"900 21px "+T.display,color:T.ink,margin:0}}>Weekly Pick Recap</h3>
    <p style={note}>Your picks on this browser. Match weeks run Monday–Sunday, Eastern time.</p>
    {!storageAvailable&&<p style={note}>This browser isn’t allowing saved picks to be read.</p>}
    {storageAvailable&&!group&&<p style={note}>No picks saved this season. Make a pick before kickoff to start your recap.</p>}
    {group&&<div style={{marginTop:10,padding:"10px clamp(8px,2.5vw,14px)",border:`1px solid ${T.border}`,background:T.card,minWidth:0}}>
      {weeks.length>1?<label style={{display:"flex",flexWrap:"wrap",gap:6,alignItems:"center",font:"700 12px "+T.sans,color:T.ink}}>
        Match week
        <select value={group.key} onChange={e=>setWeekKey(e.target.value)} style={{maxWidth:"100%",minHeight:44,background:T.surface,color:T.ink,border:`1px solid ${T.border}`,padding:"6px 8px"}}>
          {weeks.map(w=><option key={w.key} value={w.key}>{w.label}</option>)}
        </select>
      </label>:<div style={{font:"700 12px "+T.sans,color:T.textDim}}>{group.label}</div>}
      <p aria-live="polite" style={{font:"900 24px "+T.display,color:T.ink,margin:"8px 0 0",overflowWrap:"anywhere"}}>
        {share||"No verified results yet"}
      </p>
      <p style={note}>{[
        group.pending?countText(group.pending,"pick")+" awaiting a verified result":null,
        group.upcoming?countText(group.upcoming,"pick")+" before kickoff":null,
        share?"Only verified results count.":null
      ].filter(Boolean).join(" · ")}</p>
      <details style={{marginTop:4}}>
        <summary style={{cursor:"pointer",minHeight:44,padding:"12px 0",boxSizing:"border-box",font:"700 13px "+T.sans,color:T.ink}}>See this week’s picks</summary>
        <ul style={{margin:"0 0 9px 16px",padding:0}}>{group.rows.map(({pick:p,kickoff,result,status})=><li key={p.key} style={note}>
          <strong>{nameOf(teamNames,p.home)} vs {nameOf(teamNames,p.away)}</strong> · <time dateTime={kickoff}>{fmtETTime(kickoff)}</time><br/>
          Pick: {outcomeLabel(p,p.choice,teamNames)}. {result
            ?` ${result.correct?"Correct.":"Incorrect."} ${result.outcome==="draw"?"Draw.":outcomeLabel(p,result.outcome,teamNames)+(p.competition==="playoffs"&&p.round!=="cup"?" advanced.":" won.")}`
            :status==="upcoming"?" Saved before kickoff.":" Awaiting a verified result."}
          {result?.leanCorrect!=null&&" The saved Index lean was "+(result.leanCorrect?"correct.":"incorrect.")}
        </li>)}</ul>
      </details>
      {share&&<ShareActions url={url} label="Share recap" title="My Weekly Pick Recap" filename={cardFile("weekly-pick-recap-"+group.key)}
        text={share+" in the "+group.label+" match week on USA Footy Index."} imageKey={group.key+":"+share} makeImage={()=>recapCard(group)}/>}
    </div>}
  </section>;
}
