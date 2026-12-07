import { useEffect, useMemo, useState } from "../ui/runtime.jsx";
import { T } from "../theme.mjs";
import { fmtETTime } from "../util/format.mjs";
import { playoffScoreLine } from "../data/home-fixtures.mjs";
import { changesSinceVisit, visitScope, visitSnapshot } from "../data/return-visit.mjs";

function read(key) {
  try { return JSON.parse(window.localStorage.getItem(key) || "null"); }
  catch { return null; }
}

export function HomeReturn({ season, club, generated, matches, playoffs, players }) {
  const [key] = useState(() => visitScope(season, club));
  const [previous] = useState(() => read(key));
  const snapshot = useMemo(() => visitSnapshot({ season, club, generated, matches, playoffs, players }),
    [season, club, generated, matches, playoffs, players]);
  useEffect(() => {
    if (!snapshot) return;
    // Keep the last successful playoff comparison point if the optional feed is down.
    const saved = read(key);
    const next = snapshot.playoffs === null && Array.isArray(saved?.playoffs)
      ? { ...snapshot, playoffs: saved.playoffs } : snapshot;
    try { window.localStorage.setItem(key, JSON.stringify(next)); }
    catch { /* Private browsing or full storage: the page works without a baseline. */ }
  }, [key, snapshot]);
  const changes = changesSinceVisit(previous, snapshot);
  if (!changes.length) return null;
  const copy = row => {
    if (row.type === "result") return [row.feed === "playoffs" ? "New playoff result" : "New regular-season result", playoffScoreLine(row)];
    if (row.type === "kickoff") return [row.feed === "playoffs" ? "Playoff kickoff" : "Regular-season kickoff", row.home + " vs " + row.away + " · " + fmtETTime(row.date)];
    return ["Grade jump", row.name + " · " + row.old + " → " + row.grade];
  };
  return <section aria-labelledby="return-visit-title" style={{border:`1px solid ${T.border}`,borderLeft:`3px solid ${T.accent}`,background:T.surface,padding:"10px 12px",margin:"10px 0 12px",minWidth:0}}>
    <h2 id="return-visit-title" style={{fontFamily:T.display,fontSize:17,color:T.ink,marginBottom:5}}>Since your last visit</h2>
    <ul style={{listStyle:"none",display:"grid",gap:4,fontFamily:T.sans,fontSize:13,color:T.text,overflowWrap:"anywhere"}}>
      {changes.map(row=>{
        const [label,value]=copy(row);
        const highlight=row.type==="result"||row.type==="grade";
        return <li key={row.type}><strong>{label}:</strong>{" "}{highlight
          ? <span key={value} className="home-update-highlight" style={{"--home-update-tint":T.accent+"30"}}>{value}</span>
          : value}</li>;
      })}
    </ul>
  </section>;
}

export function CompactWire({ items }) {
  const [open,setOpen] = useState(false);
  if (!items.length) return null;
  return <section aria-label="The Wire" style={{margin:"10px 0 18px",border:`1px solid ${T.border}`,background:T.surface}}>
    <div style={{display:"grid",gridTemplateColumns:"auto minmax(0,1fr) auto",alignItems:"center",gap:7,paddingLeft:8,minHeight:44}}>
      <span style={{fontFamily:T.mono,fontWeight:700,fontSize:10,color:T.accent,whiteSpace:"nowrap"}}>THE WIRE</span>
      <span style={{fontFamily:T.sans,fontSize:12,color:T.text,whiteSpace:"nowrap",textOverflow:"ellipsis",overflow:"hidden"}}>{items[0]}</span>
      <button type="button" aria-expanded={open} aria-controls="home-wire-stories" aria-label={open?"Less from The Wire":"More from The Wire"} onClick={()=>setOpen(v=>!v)} style={{fontFamily:T.sans,fontSize:12,fontWeight:700,minWidth:44,minHeight:44,padding:"0 7px",background:"none",border:0,color:T.ink,cursor:"pointer"}}>{open?"Less":"More"}</button>
    </div>
    <ul id="home-wire-stories" hidden={!open} style={{borderTop:`1px solid ${T.border}`,padding:"7px 12px 9px 24px",fontFamily:T.sans,fontSize:13,lineHeight:1.6,color:T.text,overflowWrap:"anywhere"}}>
      {items.map((item,i)=><li key={i}>{item}</li>)}
    </ul>
  </section>;
}
