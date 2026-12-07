import { useMemo, useRef, useState } from "../ui/runtime.jsx";
import { T } from "../theme.mjs";
import { cardFile, cardFrame, cardTrunc, F_DISPLAY, F_MONO, renderCard } from "../cards/share-cards.jsx";
import { ShareActions } from "./share-actions.jsx";
import { XIChallengeComparison, XIChallengeShare } from "./xi-challenge.jsx";
import { makeXIPlayerIndex, readXI, writeXI, xiSelection, xiSharePath, xiSlots, xiFromSearch, xiMatchFromSearch, xiCandidates, xiTransfer, XI_DEFAULT, XI_FORMATIONS, XI_MODES, XI_NAMES } from "../data/build-your-xi.mjs";

const ink="#182822", paper="#FAF1DA", grass="#264435", chalk="#809282";
const local=()=>{try{return globalThis.localStorage;}catch{return null;}};
const selectionCount=s=>s.slots.filter(Boolean).length;

export function renderXICard(season,selection,index){
  return renderCard(x=>{
    cardFrame(x,{kicker:`${season} MLS · Fan lineup`,title:`My MLS XI · ${selection.formation}`,sub:selection.mode==="club"?"One player per club challenge":"Pick your lineup. Make the case."});
    x.fillStyle=grass;x.fillRect(48,218,1104,350);
    x.strokeStyle=chalk;x.lineWidth=1.5;x.strokeRect(60,229,1080,328);
    x.beginPath();x.moveTo(60,386);x.lineTo(1140,386);x.stroke();x.beginPath();x.arc(600,386,38,0,Math.PI*2);x.stroke();

    let slot=0;
    const rows=XI_FORMATIONS[selection.formation];
    rows.forEach(({slots},i)=>{
      const height=328/rows.length, y=229+i*height,w=Math.min(240,980/slots.length), gap=12;
      slots.forEach((id,j)=>{
        const p=index.slugs[selection.slots[slot++]];
        const x0=600+(j-(slots.length-1)/2)*(w+gap)-w/2;
        x.fillStyle=paper;x.fillRect(x0,y+5,w,height-10);
        x.fillStyle=ink;x.textAlign="center";
        x.font=`700 12px ${F_MONO}`;x.fillText(id+(p?.club?" · "+p.club:""),x0+w/2,y+24);
        x.font=`700 ${rows.length===5?20:23}px ${F_DISPLAY}`;
        x.fillText(cardTrunc(x,p?.name||"Unfilled",w-14),x0+w/2,y+(rows.length===5?46:53));
      });
    });
    x.fillStyle=T.bg;x.fillRect(762,62,390,23);
    x.fillStyle=T.ink;x.fillRect(0,586,1200,44);x.fillStyle=T.bg;x.textAlign="left";
    x.font=`700 14px ${F_MONO}`;x.fillText("USFOOTYINDEX.COM",48,614);
    x.textAlign="right";x.fillText("FAN SELECTION · NOT AN OFFICIAL LINEUP",1152,614);x.textAlign="left";
  });
}

function XIPitch({selection,index,active,onSelect}){
  let offset=0;
  return <div aria-label={selection.formation+" formation"} style={{position:"relative",background:grass,border:`1px solid ${grass}`,padding:"10px 6px",minWidth:0}}>
    <div aria-hidden="true" style={{position:"absolute",inset:6,border:`1px solid ${chalk}`,pointerEvents:"none"}}/>
    <div aria-hidden="true" style={{position:"absolute",inset:"50% 6px auto",borderTop:`1px solid ${chalk}`,pointerEvents:"none"}}/>
    <div aria-hidden="true" style={{position:"absolute",top:"50%",left:"50%",width:55,height:55,transform:"translate(-50%,-50%)",border:`1px solid ${chalk}`,borderRadius:"50%",pointerEvents:"none"}}/>
    {XI_FORMATIONS[selection.formation].map(({slots})=><div key={slots.join(":")} style={{position:"relative",display:"flex",justifyContent:"center",gap:5,margin:"5px 1px"}}>
      {slots.map(id=>{
        const i=offset++, p=index.slugs[selection.slots[i]], isActive=active===i;
        return <button key={id} type="button" aria-pressed={isActive} aria-label={XI_NAMES[id]+": "+(p?.name||"Choose a player")}
          onClick={()=>onSelect(i)} title={p?.name||XI_NAMES[id]} style={{flex:"1 1 0",maxWidth:148,minWidth:0,minHeight:55,
            font:`700 12px ${T.sans}`,background:isActive?"#F6D997":paper,color:ink,border:isActive?"2px solid #82511A":"1px solid #E1D3AB",
            cursor:"pointer",padding:"4px 2px",textAlign:"center",overflow:"hidden",lineHeight:1.2}}>
          <span style={{display:"block",font:`700 10px ${T.mono}`,color:"#455649"}}>{id}{p?.club?" · "+p.club:""}</span>
          <span style={{display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",paddingTop:3}}>{p?.name||"Pick player"}</span>
        </button>;
      })}
    </div>)}
  </div>;
}

const helper=()=>({font:`400 13px/1.5 ${T.sans}`,color:T.textDim,margin:"4px 0"});
const control=()=>({font:`700 13px ${T.sans}`,minHeight:44,minWidth:44,maxWidth:"100%",padding:"6px 10px",color:T.ink,background:T.surface,
  border:`1px solid ${T.border}`});

export function BuildYourXI({players,season,currentSeason=season,search}){
  const incoming=typeof search==="string"?search:(globalThis.location?.search||"");
  // Reinitialize only on actual route or season changes, never while a user edits a shared XI.
  return <XIDesk key={season+":"+incoming} players={players} season={season} current={season===currentSeason} search={incoming}/>;
}

function XIDesk({players,season,current,search}){
  const index=useMemo(()=>makeXIPlayerIndex(players,{current}),[players,current]);
  const matchRequested=useMemo(()=>new URLSearchParams(search.slice(0,3500)).has("versus"),[search]);
  const match=useMemo(()=>xiMatchFromSearch(search,season,index,{allowClubChallenge:current}),[search,season,index,current]);
  const incoming=useMemo(()=>matchRequested?null:xiFromSearch(search,season),[search,season,matchRequested]);
  const badLink=!matchRequested&&!incoming&&new URLSearchParams(search.slice(0,1800)).has("xi");
  const [stored,setStored]=useState(()=>readXI(local(),season));
  const [lineup,setLineup]=useState(()=>match?(match.reply||{...match.opponent,slots:[]}):
    incoming||readXI(local(),season)||{formation:XI_DEFAULT,mode:"open",slots:[]});
  const [active,setActive]=useState(null),[playerQuery,setPlayerQuery]=useState(""),[status,setStatus]=useState("");
  const [showMore,setShowMore]=useState(false);
  const queryField=useRef(null);
  const opts={allowClubChallenge:current};
  const activeLineup=match?{...lineup,formation:match.opponent.formation,mode:match.opponent.mode}:lineup;
  const view=xiSelection(activeLineup,index,opts),count=selectionCount(view);
  const playerCount=Object.keys(index.slugs).length,total=xiSlots(view.formation).length;
  const activeSlot=active===null?null:xiSlots(view.formation)[active];
  const matches=xiCandidates(view,index,active,playerQuery);
  const selected=active===null?"":view.slots[active];
  const complete=count===total;
  const link=complete&&!match?xiSharePath(season,view):null;
  const comparisonRef=useRef(null), replyRef=useRef(null);
  const ctl=control(), small=helper();
  const open=(i)=>{
    setActive(i);setPlayerQuery("");setShowMore(false);setStatus("");
    requestAnimationFrame(()=>queryField.current?.focus());
  };
  const apply=(slot,slug)=>{
    const slots=view.slots.slice();slots[slot]=slug;
    const next=xiSelection({...view,slots},index,opts);
    setLineup(next);
    setPlayerQuery("");setShowMore(false);
    if(slug&&!next.slots[slot]){setStatus("That player isn’t eligible for this slot.");return;}
    setStatus(slug?`${index.slugs[slug].name} added at ${XI_NAMES[xiSlots(view.formation)[slot].id]}.`:"Player removed.");
    if(slug){
      const nextSlot=next.slots.findIndex((s,i)=>i>slot&&!s);
      const firstEmpty=next.slots.findIndex(s=>!s);
      const destination=nextSlot>=0?nextSlot:firstEmpty;
      if(destination>=0){setActive(destination);requestAnimationFrame(()=>queryField.current?.focus());}
      else setActive(null);
    }else requestAnimationFrame(()=>queryField.current?.focus());
  };
  return <section aria-labelledby="build-xi-title" style={{maxWidth:1100,margin:"16px auto",padding:"clamp(12px,3vw,24px)",minWidth:0,
    background:T.surface,border:`1px solid ${T.border}`,borderTop:`3px solid ${T.ink}`}}>
    <p style={{...small,color:T.accent,font:`700 11px ${T.mono}`,textTransform:"uppercase",letterSpacing:".1em"}}>{season} MLS regular season · Fan lineup</p>
    <h1 id="build-xi-title" style={{margin:"2px 0 6px",font:`900 clamp(28px,6vw,46px) ${T.display}`,color:T.ink}}>Build Your XI</h1>
    <p style={small}>Pick a formation, fill your lineup, and share it. It’s your team, not an official lineup.</p>
    {badLink&&<p style={small}>This lineup link couldn’t be read for the selected season.</p>}
    {matchRequested&&!match&&<p role="status" style={small}>This challenge couldn’t be verified for the selected season. You can still build an independent XI.</p>}
    {match&&<div ref={comparisonRef} aria-label="Lineup comparison" tabIndex={-1}>
      <XIChallengeComparison season={season} opponent={match.opponent} reply={view} index={index} complete={complete}
        onBuild={()=>{replyRef.current?.focus({preventScroll:true});replyRef.current?.scrollIntoView({block:"center"});}}/>
    </div>}
    <style>{".ufx-xi-layout{display:grid;grid-template-columns:minmax(0,1.38fr) minmax(0,1fr);gap:12px}.ufx-xi-controls{display:flex;flex-wrap:wrap;gap:8px;align-items:end}.ufx-xi-root button:focus-visible,.ufx-xi-root input:focus-visible,.ufx-xi-root select:focus-visible{outline:2px solid #B46B24;outline-offset:2px}@media(max-width:760px){.ufx-xi-layout{grid-template-columns:minmax(0,1fr)}}"}</style>
    <div className="ufx-xi-root">
      <div className="ufx-xi-controls" style={{margin:"12px 0"}}>
        <label style={{...small,margin:0}}>Formation
          <select value={view.formation} disabled={!!match} onChange={e=>{
            const next=xiTransfer(view,e.target.value,index,opts);
            setLineup(next);setActive(null);setStatus(count>selectionCount(next)?"Players without an eligible spot in the new formation were removed.":"Formation updated.");
          }} style={{...ctl,display:"block",marginTop:3}}>
            {Object.keys(XI_FORMATIONS).map(f=><option key={f}>{f}</option>)}
          </select>
        </label>
        {current&&<label style={{...small,margin:0}}>Challenge
          <select value={view.mode} disabled={!!match} onChange={e=>{
            const next=xiSelection({...view,mode:e.target.value},index,opts);
            setLineup(next);setActive(null);setStatus(next.dropped?"Extra players from the same club were removed.":"Challenge updated.");
          }} style={{...ctl,display:"block",marginTop:3}}>
            {Object.entries(XI_MODES).map(([value,text])=><option key={value} value={value}>{text}</option>)}
          </select>
        </label>}
        <p style={{...small,fontWeight:700,paddingBottom:8}}>{count} of {total} selected</p>
      </div>
      {view.mode==="club"&&<p style={{...small,marginBottom:8}}>Debate prompt: What’s the best XI you can build using 11 different MLS clubs?</p>}
      {playerCount>0&&view.dropped>0&&<p style={{...small,color:T.accent}}>Some picks didn’t match this season, position group, or challenge. Those spots are empty.</p>}
      {!playerCount&&<p style={small}>No eligible players are available for this season.</p>}
      <div className="ufx-xi-layout" ref={replyRef} tabIndex={match?-1:undefined} aria-label={match?"Build your reply XI":undefined}>
        <XIPitch selection={view} index={index} active={active} onSelect={open}/>
        <div aria-label="Choose a player" style={{minWidth:0,padding:10,background:T.card,border:`1px solid ${T.borderLt}`}}>
          {!activeSlot?<p style={small}>{complete?"Your lineup is complete. Select any spot to make a change.":"Select an open spot on the pitch to pick a player."}</p>:<>
            <h2 style={{font:`700 22px ${T.display}`,color:T.ink,margin:"0 0 4px"}}>{XI_NAMES[activeSlot.id]}</h2>
            {selected&&<p style={small}>Selected: <strong>{index.slugs[selected].name}</strong>{" "}<button type="button" style={{...ctl,cursor:"pointer"}} onClick={()=>apply(active,"")}>Remove</button></p>}
            <label style={small}>Find players by name or club
              <input ref={queryField} type="search" value={playerQuery} onChange={e=>{setPlayerQuery(e.target.value);setShowMore(false);}}
                maxLength={80} style={{...ctl,width:"100%",boxSizing:"border-box",display:"block",marginTop:3,fontWeight:400}}/>
            </label>
            {!matches.length&&<p style={small}>No eligible players match that search.</p>}
            {matches.length>0&&<ul aria-label="Eligible players" style={{listStyle:"none",padding:0,margin:"7px 0",maxHeight:268,overflowY:"auto"}}>
              {matches.slice(0,showMore?matches.length:12).map(p=><li key={p.slug} style={{marginBottom:3}}>
                <button type="button" aria-current={selected===p.slug?"true":undefined} onClick={()=>apply(active,p.slug)}
                  style={{...ctl,width:"100%",textAlign:"left",cursor:"pointer",display:"flex",justifyContent:"space-between",alignItems:"center",gap:5}}>
                  <span style={{overflowWrap:"anywhere"}}>{p.name}{p.club&&<small style={{display:"block",color:T.textDim}}>{p.clubName}</small>}</span>
                  {p.grade!==null&&<span style={{whiteSpace:"nowrap"}} aria-label={`Index grade ${p.grade}`}>{p.grade}</span>}
                </button>
              </li>)}
            </ul>}
            {matches.length>12&&!showMore&&<button type="button" style={{...ctl,cursor:"pointer"}} onClick={()=>setShowMore(true)}>Show all {matches.length} matches</button>}
          </>}
        </div>
      </div>
      <p style={{...small,marginTop:8}}>Spots use each player’s listed position group. {current?"Available players have league minutes and a confirmed club.":"Available players logged minutes in the selected season."}</p>
      <div className="ufx-xi-controls" style={{marginTop:8}}>
        {!match&&count>0&&<button type="button" style={{...ctl,cursor:"pointer"}} onClick={()=>{
          if(writeXI(local(),season,view)){setStored(view);setStatus("Lineup saved on this device.");}
          else setStatus("Couldn’t save on this device. You can share a complete XI instead.");
        }}>Save on this device</button>}
        {!match&&stored&&<button type="button" style={{...ctl,cursor:"pointer"}} onClick={()=>{
          setLineup(stored);setActive(null);setStatus("Loaded your saved lineup.");
        }}>Load saved XI</button>}
        {count>0&&<button type="button" style={{...ctl,cursor:"pointer"}} onClick={()=>{
          setLineup({...view,slots:[]});setActive(null);setStatus("Lineup cleared. Saved picks are unchanged.");
        }}>Clear pitch</button>}
        {link&&<ShareActions url={link} title={`My ${season} MLS XI · ${view.formation}`}
          text={`Here’s my ${season} MLS XI. Who makes yours?`} label="Share XI" imageKey={JSON.stringify(view)}
          filename={cardFile(season+"-mls-xi-"+view.formation)} makeImage={()=>renderXICard(season,view,index)}/>}
        {complete&&!match&&<XIChallengeShare season={season} lineup={view}/>}
        {complete&&match&&<button type="button" style={{...ctl,cursor:"pointer"}}
          onClick={()=>{comparisonRef.current?.focus({preventScroll:true});comparisonRef.current?.scrollIntoView({block:"start"});}}>Review and share comparison</button>}
      </div>
      <p role="status" style={{...small,minHeight:"1.5em"}}>{status}</p>
    </div>
  </section>;
}
