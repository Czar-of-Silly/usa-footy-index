import { useEffect, useMemo, useState } from "../ui/runtime.jsx";
import { T } from "../theme.mjs";
import { MLS_TEAMS } from "../data/teams.mjs";
import { scoutWeek } from "../data/weekly-pick-recap.mjs";
import { CLUB_DEBATE_PATH, CLUB_DEBATE_STORAGE, clubDebate, clubDebateSharePath, readClubDebateRequest, readClubDebateVote, saveClubDebateVote } from "../data/club-debate.mjs";
import { debateCanvas } from "./who-starts.jsx";
import { ShareActions } from "./share-actions.jsx";
import { cardFile, cardTrunc, F_MONO } from "../cards/share-cards.jsx";

const publicOrigin="https://usfootyindex.com";
const clubs=[...MLS_TEAMS].sort((a,b)=>a.name.localeCompare(b.name));
const control={minHeight:44,minWidth:44,maxWidth:"100%",cursor:"pointer",font:`700 13px ${T.sans}`,color:T.ink,
  background:T.surface,border:`1px solid ${T.border}`,padding:"7px 11px",overflowWrap:"anywhere"};
const note={font:`400 14px/1.5 ${T.sans}`,color:T.textDim,margin:"6px 0",overflowWrap:"anywhere"};
const eyebrow={font:`700 11px ${T.mono}`,letterSpacing:".1em",textTransform:"uppercase",color:T.accent,margin:0};
const nameStyle={font:`700 clamp(18px,3.5vw,30px) ${T.display}`,color:T.ink,margin:"2px 0 10px",overflowWrap:"anywhere"};
const getStorage=()=>{try{return window.localStorage;}catch{return null;}};
const initialClub=(requested,club)=>clubs.find(t=>t.abbr===(requested||club))?.abbr||"";

async function weeklyDebateCard(result,pick) {
  const card=await debateCanvas(result.record);
  const x=card.getContext("2d");
  const choice=pick?result.players[result.slugs.indexOf(pick)]?.name:null;
  x.fillStyle=T.bg;x.fillRect(44,45,1110,161);
  x.fillStyle=T.accent;x.textAlign="left";x.font=`700 20px ${F_MONO}`;
  x.fillText(cardTrunc(x,result.clubName+" · "+result.weekLabel+" ET",1060),48,86);
  x.fillStyle=T.ink;x.font=`900 53px ${T.display}`;
  x.fillText(cardTrunc(x,"Club Debate of the Week",1060),48,150);
  x.fillStyle=T.textDim;x.font=`700 23px ${F_MONO}`;
  x.fillText(cardTrunc(x,choice?"My pick: "+choice:result.prompt,1060),48,197);
  return card;
}

function PreviewDebateLink({previewOrigin,path}){
  const [show,setShow]=useState(false),[status,setStatus]=useState("");
  if(!path||previewOrigin!=="https://usfi-fan-features-preview.czar-of-silly.chatgpt.site"||
      globalThis.location?.origin!==previewOrigin)return null;
  const url=previewOrigin+path;
  return <div style={{marginTop:6,minWidth:0}}>
    <button type="button" style={control} onClick={async()=>{
      try{await navigator.clipboard.writeText(url);setShow(false);setStatus("Private preview link copied.");}
      catch{setShow(true);setStatus("Select and copy this private preview link.");}
    }}>Copy private preview link</button>
    <div role="status" style={note}>{status}</div>
    {show&&<input style={{...control,width:"100%",boxSizing:"border-box"}} readOnly aria-label="Private preview debate link" value={url} onFocus={e=>e.target.select()}/>}
  </div>;
}

function DebateDesk({players,season,currentSeason,generated,defaultClub,request,previewOrigin}) {
  const [club,setClub]=useState(()=>initialClub(request?.club,defaultClub));
  const [now,setNow]=useState(()=>Date.now());
  const [revision,setRevision]=useState(0);
  const [notice,setNotice]=useState("");
  const storage=getStorage();
  const currentWeek=scoutWeek(now)?.key;
  const saved=useMemo(()=>readClubDebateVote(storage,{club,season,week:currentWeek}),[storage,club,season,currentWeek,revision]);
  const result=useMemo(()=>clubDebate({players,club,season,currentSeason,generated,request,saved,now}),
    [players,club,season,currentSeason,generated,request,saved,now]);
  useEffect(()=>{
    const sync=e=>{if(!e||e.key===null||e.key===CLUB_DEBATE_STORAGE)setRevision(n=>n+1);};
    const timer=window.setInterval(()=>setNow(Date.now()),60_000);
    window.addEventListener("storage",sync);
    return()=>{window.clearInterval(timer);window.removeEventListener("storage",sync);};
  },[]);
  const sameVote=!!(result&&saved&&saved.week===result.week&&saved.slugs.every(s=>result.slugs.includes(s)));
  const myPick=sameVote?saved.pick:null;
  const sharedPick=result?.pick?result.players[result.slugs.indexOf(result.pick)]?.name:null;
  const selectedClubLabel=clubs.find(t=>t.abbr===club)?.name;
  const sharePath=clubDebateSharePath(result,myPick);
  const validShareTitle=result?result.players.map(p=>p.name).join(" or ")+"?":null;
  const current=String(currentSeason)===String(season);
  const locked=!!saved||!result?.isCurrentWeek;
  const plainRoute=CLUB_DEBATE_PATH+(club?"?club="+encodeURIComponent(club):"");
  return <section aria-labelledby="club-debate-title" style={{maxWidth:1000,margin:"14px auto",padding:"clamp(12px,3vw,22px)",
    minWidth:0,background:T.surface,border:`1px solid ${T.border}`,borderTop:`3px solid ${T.ink}`}}>
    <style>{".usfi-debate button:focus-visible,.usfi-debate a:focus-visible,.usfi-debate input:focus-visible,.usfi-debate select:focus-visible{outline:2px solid #a55e1f;outline-offset:2px}"}</style>
    <div className="usfi-debate">
      <p style={eyebrow}>{result?(request?.week?"Shared fan debate":"Fan debate")+" · "+result.weekLabel+" ET":"My Club · Fan debate"}</p>
      <h1 id="club-debate-title" style={{font:`900 clamp(25px,5vw,42px) ${T.display}`,color:T.ink,margin:"2px 0 4px"}}>Club Debate of the Week</h1>
      <p style={note}>Make the case for your pick. This is a fan question, not a projected lineup. Picks are saved on this browser, not counted as a public poll.</p>
      {current&&!request?.week&&!request?.invalid&&<label style={{...note,display:"block",fontWeight:700,maxWidth:"100%"}}>
        MLS club
        <select aria-label="Debate club" value={club} onChange={e=>{setClub(e.target.value);setNotice("");}}
          style={{...control,marginLeft:8,display:"inline-block",maxWidth:"min(220px,100%)"}}>
          <option value="">Choose a club</option>
          {clubs.map(t=><option key={t.abbr} value={t.abbr}>{t.name}</option>)}
        </select>
      </label>}
      {request?.week&&current&&<a href={plainRoute} style={{...control,display:"inline-flex",alignItems:"center",marginTop:5}}>See this week’s debate</a>}
      {!result&&<p role="status" style={note}>{request?.invalid||request?.week?
        "This shared debate can’t be verified for the selected season. No other players were substituted.":
        !current?"New club debates use the current MLS season.":
          !club?"Choose a club to see this week’s debate.":
            "No debate this week: this club doesn’t have two comparable, verified players in the same position group."}</p>}
      {request?.invalid&&<a href={CLUB_DEBATE_PATH} style={{...control,display:"inline-flex",alignItems:"center",marginTop:5}}>Open current club debates</a>}
      {result&&<>
        <h2 style={{...nameStyle,marginTop:14,marginBottom:4}}>{result.prompt}</h2>
        <p style={note}>{selectedClubLabel} · {result.season} MLS regular-season record · {result.record.position}s</p>
        {sharedPick&&<p style={{...note,color:T.ink}}><strong>Shared pick:</strong> {sharedPick}</p>}
        <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,margin:"10px 0"}}>
          {result.record.players.map((p,i)=>{
            const slug=result.slugs[i], selected=myPick===slug;
            return <div key={slug} style={{minWidth:0,background:T.card,border:`1px solid ${selected?T.accent:T.borderLt}`,
              borderTop:`3px solid ${selected?T.accent:T.ink}`,padding:"clamp(8px,2.5vw,16px)",overflowWrap:"anywhere"}}>
              <h3 style={nameStyle}>{p.name}</h3>
              <p style={note}><strong>{p.grade}</strong> Index grade · <strong>{p.mins}</strong> minutes</p>
              {result.record.metrics.map(m=><p key={m.label} style={note}><strong>{m.display[i]}</strong> {m.label.toLowerCase()}</p>)}
              {!locked&&<button type="button" style={{...control,marginTop:6}} onClick={()=>{
                const actual=clubDebate({players,club,season,currentSeason,generated,request,saved,now:Date.now()});
                if(actual?.week!==result.week||!actual?.isCurrentWeek||!actual.slugs.includes(slug)){
                  setNow(Date.now());setNotice("This week’s debate has changed. See the current debate before picking.");return;
                }
                const vote=saveClubDebateVote(storage,actual,slug);
                setRevision(n=>n+1);
                setNotice(vote?"Pick saved on this browser.":"Couldn’t save another pick on this browser for this club and week.");
              }}>Pick {p.name}</button>}
              {selected&&<strong style={{...eyebrow,display:"block",marginTop:8}}>Your pick</strong>}
            </div>;
          })}
        </div>
        {saved&&!myPick&&result.isCurrentWeek&&<p style={note}>You already picked in a different pairing for this club and week.</p>}
        {(!result.isCurrentWeek)&&<p style={note}>This debate is view-only. You can make a pick in the current week.</p>}
        <p style={{...note,fontSize:12}}>{result.record.metrics.map(m=>m.label+": "+m.source).join(" · ")}.
          {result.record.asOf&&" Data snapshot: "+result.record.asOf+" ET."}</p>
        <div role="status" aria-live="polite" style={note}>{notice}</div>
        {sharePath&&<ShareActions url={publicOrigin+sharePath} label={myPick?"Share my pick":"Share the debate"} title={validShareTitle}
          text={myPick?"My "+result.clubName+" debate pick: "+result.players[result.slugs.indexOf(myPick)].name+". Who would you pick?":result.prompt+" "+validShareTitle}
          imageKey={JSON.stringify([result.record,result.week,myPick])} filename={cardFile("club-debate-"+result.club+"-"+result.week)}
          makeImage={()=>weeklyDebateCard(result,myPick)}/>}
        <PreviewDebateLink previewOrigin={previewOrigin} path={sharePath}/>
      </>}
    </div>
  </section>;
}

export function ClubDebate({players,season,currentSeason=season,generated,club,search="",previewOrigin}) {
  const request=useMemo(()=>readClubDebateRequest(search),[search]);
  return <DebateDesk key={String(season)+":"+search+":"+String(club??"")} players={players} season={season}
    currentSeason={currentSeason} generated={generated} defaultClub={club} request={request} previewOrigin={previewOrigin}/>;
}
