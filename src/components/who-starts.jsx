import { T } from "../theme.mjs";
import { CARD_W, CARD_H, cardFile, cardFonts, cardFrame, cardTrunc, F_DISPLAY, F_MONO, F_SERIF } from "../cards/share-cards.jsx";
import { whoStartsRecord } from "../cards/who-starts.mjs";
import { ShareActions } from "./share-actions.jsx";

const dash="—";

const warnings={
  select:"Add exactly two players in the same position group to make a shareable debate card.",
  position:"Choose two players in the same position group to make a debate card.",
  season:"Choose two players from the same season.",
};
const gradeLabel=p=>p.grade===null?"Grade unavailable":p.provisional?"Provisional Index grade":"Index grade";

export async function debateCanvas(record) {
  await cardFonts();
  const c=document.createElement("canvas"); c.width=CARD_W;c.height=CARD_H;
  const x=c.getContext("2d");
  if(!x)throw new Error("Card drawing is unavailable.");
  cardFrame(x,{kicker:`${record.season} MLS ${record.archive?"archive":"regular season"} · ${record.position} debate`,title:"Who starts?",sub:"Make the case for your pick."});
  // The standardized frame footer mentions the common providers. Replace it
  // with this card's exact metric coverage and verified snapshot date.
  x.fillStyle=T.bg;x.fillRect(770,64,383,24); // replace the global timestamp with the card's dated footer
  x.fillStyle=T.ink;x.fillRect(0,586,CARD_W,44);
  x.fillStyle=T.bg;x.font=`700 15px ${F_MONO}`;x.textAlign="left";x.fillText("USFOOTYINDEX.COM",48,614);
  const sources=[...new Set(record.metrics.map(m=>m.source))].join(" · ");
  const footer=[sources,record.asOf?`Snapshot ${record.asOf} ET`:null].filter(Boolean).join("  |  ");
  x.textAlign="right";x.font=`400 13px ${F_MONO}`;x.fillText(footer||"SEASON RECORD",1152,614);
  x.textAlign="left";
  record.players.forEach((p,i)=>{
    const left=48+i*569;
    x.fillStyle=T.surface;x.fillRect(left,228,535,326);x.strokeStyle=T.borderLt;x.strokeRect(left,228,535,326);
    x.fillStyle=T.accent;x.fillRect(left,228,535,3);
    x.fillStyle=T.ink;x.font=`700 42px ${F_DISPLAY}`;x.fillText(cardTrunc(x,p.name,484),left+24,283);
    x.fillStyle=T.textDim;x.font=`400 22px ${F_SERIF}`;x.fillText(cardTrunc(x,p.team||"Club not verified",484),left+24,314);
    x.fillStyle=T.ink;x.font=`900 68px ${F_DISPLAY}`;x.fillText(p.grade??dash,left+24,400);
    x.fillStyle=T.textDim;x.font=`700 17px ${F_MONO}`;x.fillText(gradeLabel(p),left+24,434);
    x.textAlign="right";x.fillText("Minutes",left+510,380);
    x.fillStyle=T.ink;x.font=`700 32px ${F_DISPLAY}`;x.fillText(p.mins??dash,left+510,416);
    x.textAlign="left";
    x.fillStyle=T.borderLt;x.fillRect(left+24,448,486,1);
    if(!record.metrics.length){x.fillStyle=T.textDim;x.font=`400 19px ${F_SERIF}`;x.fillText("Comparable stats unavailable",left+24,483);}
    record.metrics.forEach((m,j)=>{
      const y=486+j*40;
      x.fillStyle=T.ink;x.font=`700 21px ${F_SERIF}`;x.fillText(m.label,left+24,y);
      x.textAlign="right";x.font=`700 25px ${F_DISPLAY}`;x.fillText(m.display[i],left+510,y);x.textAlign="left";
    });
  });
  return c;
}

export function WhoStarts({players,season,generated,archive=false,legacy=archive,url,onPlayer}) {
  const r=whoStartsRecord(players,{season,generated,archive,legacy});
  const frame={padding:"clamp(10px, 3vw, 22px)",margin:"14px 0 18px",border:`1px solid ${T.border}`,borderTop:`3px solid ${T.ink}`,
    background:T.surface,minWidth:0};
  const kicker={margin:0,font:`700 11px ${T.mono}`,color:T.accent,letterSpacing:".07em",textTransform:"uppercase"};
  const title={font:`900 clamp(24px,5vw,38px) ${T.display}`,color:T.ink,margin:"2px 0 6px"};
  const info={font:`400 13px/1.5 ${T.sans}`,color:T.textDim,margin:0};
  const emphasis={display:"block",font:`700 clamp(17px,3vw,24px) ${T.display}`,lineHeight:1.15,color:T.ink,margin:"3px 0"};
  const cell={minWidth:0,overflowWrap:"anywhere",background:T.card,padding:"clamp(8px,2vw,14px)",border:`1px solid ${T.borderLt}`};
  return <section aria-label="Who starts?" style={frame}>
    <p style={kicker}>{r.state==="ready"?`${r.season} MLS ${r.archive?"archive":"regular season"} · ${r.position}`:"The debate card"}</p>
    <h2 style={title}>Who starts?</h2>
    {r.state!=="ready"?<>
      <p style={info}>{warnings[r.state]}</p>
      {url&&<div style={{marginTop:8}}><ShareActions title="MLS player comparison | USA Footy Index" url={url}/></div>}
    </>:<>
      <p style={info}>Make the case for your pick.</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,margin:"10px 0"}}>
        {r.players.map((p,i)=><div key={i} style={cell}>
          {onPlayer?<button type="button" onClick={()=>onPlayer(players[i])} style={{...emphasis,background:"none",border:0,borderBottom:`1px solid ${T.border}`,cursor:"pointer",padding:"0 0 4px",textAlign:"left",minHeight:44,maxWidth:"100%"}}>{p.name}</button>:<strong style={emphasis}>{p.name}</strong>}
          <p style={info}>{p.team??"Club unavailable"}</p>
          <p style={{...info,marginTop:8}}><strong style={emphasis}>{p.grade??dash}</strong>{gradeLabel(p)}</p>
          <p style={{...info,marginTop:5}}><strong>{p.mins??dash}</strong> minutes</p>
          {r.metrics.map(m=><p key={m.label} style={{...info,marginTop:4}}><strong>{m.display[i]}</strong> {m.label.toLowerCase()}</p>)}
        </div>)}
      </div>
      {!r.metrics.length&&<p style={info}>No verified comparable position stats for both players.</p>}
      {r.metrics.length===1&&<p style={info}>No second comparable stat was verified for both players.</p>}
      <p style={{...info,fontSize:11,margin:"0 0 8px"}}>{r.metrics.length? r.metrics.map(m=>`${m.label}: ${m.source}`).join(" · ")+". ":""}{r.asOf?`Snapshot: ${r.asOf} ET.`:""}</p>
      {url&&<ShareActions title={`Who starts? ${r.players[0].name} vs ${r.players[1].name}`} url={url}
        text={`Who starts: ${r.players[0].name} or ${r.players[1].name}? Make the case for your pick.`} imageKey={JSON.stringify(r)}
        filename={cardFile(`who-starts-${r.players[0].name}-vs-${r.players[1].name}`)} makeImage={()=>debateCanvas(r)}/>}
    </>}
  </section>;
}
