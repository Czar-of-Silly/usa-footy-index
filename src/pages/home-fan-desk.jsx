import { T } from "../theme.mjs";

const item={display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",alignItems:"center",gap:8,
  minHeight:48,padding:"6px 0",color:T.ink,textDecoration:"none"};
const secondary={display:"inline-flex",alignItems:"center",minHeight:44,color:T.ink,font:`700 13px ${T.sans}`,textUnderlineOffset:3};
const toolsCopy={font:`400 13px/1.3 ${T.sans}`,color:T.textDim,overflowWrap:"anywhere"};

export function HomeFanDesk({xiHref,debateHref,scoutHref,recapHref,compareHref,scoutDescription,onXI,onDebate,onScout,onCompare}) {
  const links=[
    {title:"Build Your XI",description:"Pick eleven and challenge a friend.",href:xiHref,onClick:onXI},
    {title:"Club Debate of the Week",description:"Compare club players and make your pick.",href:debateHref,onClick:onDebate},
    {title:"Opponent Scout",description:scoutDescription,href:scoutHref,onClick:onScout},
  ];
  return <section className="home-fan-desk" aria-labelledby="home-fan-desk-title" style={{margin:"12px 0 14px",padding:"9px 11px 0",
    background:T.surface,border:`1px solid ${T.border}`,borderTop:`2px solid ${T.ink}`,minWidth:0}}>
    <style>{".home-fan-desk a:focus-visible{outline:2px solid currentColor;outline-offset:2px}"}</style>
    <h2 id="home-fan-desk-title" style={{font:`900 19px ${T.display}`,color:T.ink,margin:"0 0 4px"}}>Fan Desk</h2>
    <ul style={{listStyle:"none",padding:0,margin:0}}>
      {links.map(({title,description,href,onClick})=><li key={title} style={{borderTop:`1px solid ${T.borderLt}`}}>
        <a href={href} onClick={onClick} style={item}>
          <span style={{minWidth:0}}><strong style={{display:"block",font:`700 14px ${T.sans}`,overflowWrap:"anywhere"}}>{title}</strong>
            <span style={{...toolsCopy,display:"block",marginTop:2}}>{description}</span>
          </span>
          <span aria-hidden="true" style={{color:T.accent,fontSize:19}}>›</span>
        </a>
      </li>)}
    </ul>
    <div style={{borderTop:`1px solid ${T.borderLt}`,display:"flex",flexWrap:"wrap",gap:"0 16px"}}>
      <a href={recapHref} style={secondary}>Weekly Pick Recap</a>
      <a href={compareHref} onClick={onCompare} style={secondary}>Who starts? Compare players</a>
    </div>
  </section>;
}
