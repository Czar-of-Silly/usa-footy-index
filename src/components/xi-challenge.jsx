import { T } from "../theme.mjs";
import { cardFile, cardFrame, cardTrunc, F_MONO, F_SERIF, renderCard } from "../cards/share-cards.jsx";
import { XI_MODES, XI_NAMES, xiMatchPath, xiPreviewMatchUrl, xiSlots } from "../data/build-your-xi.mjs";
import { ShareActions } from "./share-actions.jsx";

const note={fontFamily:T.sans,fontSize:13,lineHeight:1.5,margin:"6px 0",color:T.textDim};
const name=(index,lineup,i)=>index.slugs[lineup?.slots[i]]?.name||"Unfilled";
const s={borderBottom:`1px solid ${T.borderLt}`,padding:"6px 5px",overflowWrap:"anywhere",verticalAlign:"top"};
const previewLink={...note,display:"inline-flex",alignItems:"center",minHeight:44,color:T.ink,fontWeight:700,padding:"0 4px",overflowWrap:"anywhere"};

export function renderXIMatchCard(season,opponent,reply,index){
  return renderCard(x=>{
    cardFrame(x,{kicker:`${season} MLS · Fan challenge`,title:"Challenge a Friend",
      sub:`${opponent.formation} · ${XI_MODES[opponent.mode]} · Two fan lineups`});
    x.fillStyle=T.ink;x.fillRect(48,224,1104,29);
    x.fillStyle=T.bg;x.font=`700 15px ${F_MONO}`;
    x.fillText("SPOT",62,243);x.fillText("CHALLENGER XI",155,243);x.fillText("REPLY XI",649,243);
    xiSlots(opponent.formation).forEach(({id},i)=>{
      const y=253+i*29;
      x.fillStyle=i%2?T.surface:T.card;x.fillRect(48,y,1104,29);
      x.fillStyle=T.accent;x.font=`700 14px ${F_MONO}`;x.fillText(id,62,y+20);
      x.fillStyle=T.ink;x.font=`700 19px ${F_SERIF}`;
      x.fillText(cardTrunc(x,name(index,opponent,i),460),155,y+21);
      x.fillText(cardTrunc(x,name(index,reply,i),478),649,y+21);
    });
    x.fillStyle=T.ink;x.fillRect(0,587,1200,43);
    x.fillStyle=T.bg;x.font=`700 14px ${F_MONO}`;
    x.fillText("USFOOTYINDEX.COM",48,614);
    x.textAlign="right";x.fillText("FAN PICKS · NOT OFFICIAL LINEUPS",1152,614);x.textAlign="left";
  });
}

export function XIChallengeShare({season,lineup}){
  const url=xiMatchPath(season,lineup);
  if(!url)return null;
  const preview=xiPreviewMatchUrl(globalThis.location?.origin,season,lineup);
  return <div style={{minWidth:0}}><ShareActions url={url} title="Challenge a Friend · Build Your XI"
    text={`Build an MLS XI against mine: ${lineup.formation}, ${XI_MODES[lineup.mode].toLowerCase()}. Who makes your team?`}
    label="Challenge a Friend"/>
    {preview&&<a style={previewLink} aria-label="Try challenge link in private preview" href={preview} target="_blank" rel="noopener noreferrer">Try invite in this preview</a>}
  </div>;
}

export function XIChallengeComparison({season,opponent,reply,index,complete,onBuild}){
  const url=complete?xiMatchPath(season,opponent,reply):null;
  const preview=url?xiPreviewMatchUrl(globalThis.location?.origin,season,opponent,reply):null;
  return <section aria-labelledby="xi-challenge-title" style={{padding:"10px clamp(7px,2.4vw,14px)",border:`1px solid ${T.border}`,borderTop:`3px solid ${T.ink}`,background:T.card,minWidth:0,margin:"12px 0"}}>
    <h2 id="xi-challenge-title" style={{fontFamily:T.display,fontSize:24,margin:0,color:T.ink}}>Challenge a Friend</h2>
    <p style={note}>{opponent.formation} · {XI_MODES[opponent.mode]}. The rules and formation are the same for both XIs.</p>
    {!complete&&<button type="button" onClick={onBuild} style={{minHeight:44,padding:"6px 10px",margin:"2px 0 8px",border:`1px solid ${T.ink}`,background:T.ink,color:T.bg,fontFamily:T.sans,fontWeight:700,cursor:"pointer"}}>Build your reply</button>}
    <table style={{width:"100%",tableLayout:"fixed",borderCollapse:"collapse",fontFamily:T.sans,fontSize:13,textAlign:"left",color:T.ink}}>
      <thead><tr><th scope="col" style={{...s,width:"17%"}}>Spot</th><th scope="col" style={s}>Challenger XI</th><th scope="col" style={s}>Reply XI</th></tr></thead>
      <tbody>{xiSlots(opponent.formation).map(({id},i)=><tr key={id}>
        <th scope="row" style={{...s,fontFamily:T.mono,fontSize:11}} aria-label={XI_NAMES[id]}>{id}</th>
        <td style={s}>{name(index,opponent,i)}</td><td style={s}>{name(index,reply,i)}</td>
      </tr>)}</tbody>
    </table>
    <p style={note}>{complete?"Both lineups are complete. Share them side by side.":"Fill your XI below to share a side-by-side comparison. No account is needed."}</p>
    {url&&<div style={{display:"flex",flexWrap:"wrap",alignItems:"start",gap:8}}>
      <ShareActions url={url} title="Our MLS XI Challenge" text={`Two ${season} MLS lineups. Which would you start?`}
        label="Share comparison" imageKey={url} filename={cardFile(season+"-xi-challenge")} makeImage={()=>renderXIMatchCard(season,opponent,reply,index)}/>
      {preview&&<a style={previewLink} aria-label="Try comparison link in private preview" href={preview} target="_blank" rel="noopener noreferrer">Open both in this preview</a>}
    </div>}
  </section>;
}
