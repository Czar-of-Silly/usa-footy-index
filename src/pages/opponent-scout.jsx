import { useEffect, useState } from "../ui/runtime.jsx";
import { T } from "../theme.mjs";
import { WeeklyPickRecap } from "./weekly-pick-recap.jsx";
import { fmtETTime } from "../util/format.mjs";
import { ShareActions } from "../components/share-actions.jsx";
import { cardFile, cardFrame, cardTrunc, F_DISPLAY, F_MONO, F_SERIF, renderCard } from "../cards/share-cards.jsx";
import { SCOUT_STORAGE, readScoutPicks, scoutCanPick, scoutChoices, scoutIdentity, scoutPickResult, writeScoutPick } from "../data/scout-picks.mjs";

const storage=()=>{try{return window.localStorage;}catch{return null;}};
const nameOf=(names,code)=>(typeof names==="function"?names(code):names?.[code])||code;
const outcomeName=(p,choice,names)=>choice==="draw"?"Draw":nameOf(names,choice==="home"?p.home:p.away);
function pickCaption(p,names) {
  const pick=outcomeName(p,p.choice,names);
  return p.competition==="playoffs"?pick+(p.round==="cup"?" to win MLS Cup":" to advance"):p.choice==="draw"?"Draw":pick+" to win";
}
const titleFor=(p,names)=>nameOf(names,p.home)+" vs "+nameOf(names,p.away);
const lastFive=t=>t?.matches===5&&Number.isInteger(t.goalsFor)&&Number.isInteger(t.goalsAgainst)
  ? t.goalsFor+" scored · "+t.goalsAgainst+" conceded":null;

async function pickCard(p,names,matchDate) {
  const match=titleFor(p,names);
  return renderCard(x=>{
    const b=cardFrame(x,{kicker:p.competition==="playoffs"?"MLS Cup Playoffs · Fan pick":"MLS · Fan pick",
      title:"My Opponent Scout pick",sub:match+" · "+fmtETTime(matchDate)});
    x.fillStyle=T.card;x.fillRect(b.x,b.y,b.w,170);
    x.fillStyle=T.accent;x.fillRect(b.x,b.y,5,170);
    x.fillStyle=T.textDim;x.font=`700 15px ${F_MONO}`;x.fillText("MY PICK",b.x+26,b.y+45);
    x.fillStyle=T.ink;x.font=`900 48px ${F_DISPLAY}`;x.fillText(cardTrunc(x,pickCaption(p,names),b.w-52),b.x+26,b.y+116);
    x.font=`400 22px ${F_SERIF}`;x.fillText(p.lean?"Index lean when saved: "+outcomeName(p,p.lean,names):"Personal pick. Make yours at usfootyindex.com.",b.x,b.y+228);
    x.fillStyle=T.ink;x.fillRect(0,586,1200,44);x.fillStyle=T.bg;x.font=`700 14px ${F_MONO}`;
    x.fillText("USFOOTYINDEX.COM",48,614);
    x.textAlign="right";x.fillText("FAN PICK · NOT A FINAL SCORE",1152,614);x.textAlign="left";
  });
}

// The parent supplies confirmed match and verified-final evidence from the
// site's existing regular-season and playoff data gates. Never infer a playoff winner.
export function OpponentScout({club,season,fixture,verifiedFinals=[],teamNames,forecast,insights=[],battle,fixtureUrl}) {
  const [savedPicks,setSavedPicks]=useState(()=>readScoutPicks(storage()));
  const {picks,ok:storageAvailable}=savedPicks;
  const [status,setStatus]=useState("");
  const [now,setNow]=useState(()=>Date.now());
  const key=scoutIdentity(season,fixture);
  useEffect(()=>setStatus(""),[key]);
  useEffect(()=>{
    const update=()=>setNow(Date.now());
    const sync=e=>{if(e.key===null||e.key===SCOUT_STORAGE)setSavedPicks(readScoutPicks(storage()));update();};
    const visible=()=>{if(document.visibilityState==="visible")setSavedPicks(readScoutPicks(storage()));update();};
    const kickoffs=[fixture?.date,...picks.filter(p=>p.season===String(season)).map(p=>p.date)].map(Date.parse).filter(Number.isFinite);
    update();
    let timer;
    const untilKickoff=()=>{
      const current=Date.now();
      const next=kickoffs.reduce((earliest,at)=>at>current?Math.min(at,earliest):earliest,Infinity);
      if(Number.isFinite(next))timer=window.setTimeout(()=>{update();untilKickoff();},Math.min(next-current+25,2147483647));
    };
    untilKickoff();
    window.addEventListener("storage",sync);
    document.addEventListener("visibilitychange",visible);
    return()=>{window.clearTimeout(timer);window.removeEventListener("storage",sync);document.removeEventListener("visibilitychange",visible);};
  },[key,fixture?.date,season,picks]);
  const chosen=picks.find(p=>p.key===key);
  const done=chosen?scoutPickResult(chosen,verifiedFinals):null;
  const valid=key&&fmtETTime(fixture.date)&&(fixture.home===club||fixture.away===club);

  const regular=fixture?.competition==="regular-season";
  const pickHeading=regular?"Your match pick":fixture?.round==="cup"?"Who wins MLS Cup?":"Who advances?";
  const canPick=valid&&!done&&scoutCanPick(season,fixture,now,chosen);
  const isFinal=valid&&fixture.completed===true&&verifiedFinals.some(f=>scoutIdentity(season,f)===key);
  const kickoffPassed=valid&&(fixture.inProgress===true||Date.parse(fixture.date)<=now);
  const viewLabel=!valid?"MLS matchups":isFinal?"Verified final":kickoffPassed?"Kickoff passed":"MLS match preview";
  const choices=scoutChoices(fixture);
  const opponent=valid?nameOf(teamNames,fixture.home===club?fixture.away:fixture.home):"";
  const lean=regular?(forecast?.lean||null):null;
  const sub={fontFamily:T.mono,color:T.accent,fontSize:10,fontWeight:700,letterSpacing:".09em",textTransform:"uppercase"};
  const note={fontFamily:T.sans,color:T.textDim,fontSize:12,margin:"5px 0 0",lineHeight:1.45,overflowWrap:"anywhere"};
  const ctrl={border:`1px solid ${T.border}`,background:T.surface,color:T.ink,padding:"6px 10px",minHeight:44,minWidth:44,maxWidth:"100%",
    font:"700 12px "+T.sans,overflowWrap:"anywhere"};
  function save(choice) {
    const saved=writeScoutPick(storage(),season,fixture,choice,Date.now(),lean);
    setSavedPicks({ok:readScoutPicks(storage()).ok,picks:saved.picks});setNow(Date.now());
    setStatus(saved.status==="saved"?"Pick saved on this browser.":saved.status==="locked"?"Picks are closed for this match.":"This browser couldn’t save your pick.");
  }
  const summary=(p,result)=>result?<>
    <strong>{result.correct?"Your pick was right.":"Your pick didn’t land."}</strong>{" "}
    {p.competition==="playoffs"?outcomeName(p,result.outcome,teamNames)+(p.round==="cup"?" won MLS Cup.":" advanced.")
      :result.outcome==="draw"?"It finished a draw.":outcomeName(p,result.outcome,teamNames)+" won."}
    {result.leanCorrect!==null&&(" The Index lean saved with this pick "+(result.leanCorrect?"was right.":"didn’t land."))}
  </>:Date.now()>=Date.parse(p.date)?"Pick locked. Waiting for a verified result.":"Pick saved. Go back to the matchup before kickoff to change it.";
  return <section aria-label="Opponent Scout" style={{margin:"10px 0 16px",minWidth:0,padding:"12px clamp(10px,3vw,18px)",background:T.surface,border:`1px solid ${T.border}`,borderTop:`3px solid ${T.ink}`}}>
    <div style={sub}>{viewLabel}</div>
    <h2 style={{font:"900 24px "+T.display,color:T.ink,margin:"3px 0"}}>Opponent Scout</h2>
    {!valid&&<p style={note}>No confirmed matchup is selected. Picks open only for eligible fixtures before kickoff.</p>}
    {valid&&<>
      <p style={{font:"700 17px "+T.display,color:T.ink,margin:"6px 0 0",overflowWrap:"anywhere"}}>{opponent}</p>
      <p style={note}>{nameOf(teamNames,fixture.home)} vs {nameOf(teamNames,fixture.away)} · <time dateTime={fixture.date}>{fmtETTime(fixture.date)}</time>
        {" · "}{regular?"Regular season":"MLS Cup Playoffs"}</p>
      {(lastFive(forecast?.home)||lastFive(forecast?.away))&&<div style={{marginTop:10}}>
        <div style={sub}>Last 5 eligible regular-season matches</div>
        <p style={note}>Verified finals with kickoffs at least 24 hours earlier.</p>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,140px),1fr))",gap:6,marginTop:4}}>
          {[[fixture.home,forecast?.home],[fixture.away,forecast?.away]].map(([ab,t])=>lastFive(t)&&
            <div key={ab} style={{background:T.card,padding:8,overflowWrap:"anywhere",font:"700 12px "+T.sans,color:T.ink}}>
              {nameOf(teamNames,ab)}<p style={note}>{lastFive(t)}</p></div>)}
        </div></div>}
      {!!insights.length&&<dl style={{margin:"10px 0 0",display:"grid",gap:7}}>
        {insights.filter(x=>x?.label&&x?.text).map((x,i)=><div key={i}>
          <dt style={sub}>{x.label}</dt><dd style={{...note,marginLeft:0}}>{x.text}</dd>
        </div>)}
      </dl>}
      {battle?.first?.name&&battle?.second?.name&&<div style={{marginTop:9}}>
        <div style={sub}>Player battle to watch</div><p style={note}>{battle.first.name}{battle.first.label?" ("+battle.first.label+")":""} vs {battle.second.name}{battle.second.label?" ("+battle.second.label+")":""}. Not a lineup prediction.</p>
      </div>}
      {(lean||!regular)&&<p style={note}>{!regular?"Regular-season model not used for playoffs.":lean==="even"?"Index lean: no clear edge.":
        <><strong>Index lean:</strong> {outcomeName(fixture,lean,teamNames)}. Not a probability.</>}</p>}
      {regular&&forecast?.note&&<p style={note}>{forecast.note}</p>}
      {choices.length>0&&<div style={{marginTop:11,paddingTop:9,borderTop:`1px solid ${T.borderLt}`}}>
        <div style={sub}>{canPick?pickHeading:chosen?"Your saved pick":"Picks closed"}</div>
        {canPick&&<div role="group" aria-label={pickHeading} style={{display:"flex",flexWrap:"wrap",gap:6,margin:"5px 0"}}>
          {choices.map(c=><button key={c} type="button" aria-pressed={chosen?.choice===c} onClick={()=>save(c)}
            style={{...ctrl,cursor:"pointer",background:chosen?.choice===c?T.ink:T.surface,color:chosen?.choice===c?T.bg:T.ink}}>
            {outcomeName(fixture,c,teamNames)}{regular&&c!=="draw"?" win":""}</button>)}
        </div>}
        {chosen&&<p style={note}>{pickCaption(chosen,teamNames)}. {done||!canPick?summary(chosen,done):"Saved on this browser. You can change it until kickoff."}</p>}
        {!chosen&&!canPick&&<p style={note}>Picks are closed for this match.</p>}
        <p role="status" style={note}>{status}</p>
        {chosen&&fixtureUrl&&<div style={{marginTop:7}}><ShareActions url={fixtureUrl} title="My Opponent Scout pick"
          label="Share my pick" text={titleFor(chosen,teamNames)+": "+pickCaption(chosen,teamNames)+". Make your pick on USA Footy Index."}
          filename={cardFile("scout-pick-"+chosen.home+"-"+chosen.away+"-"+season)}
          imageKey={chosen.key+":"+chosen.choice} makeImage={()=>pickCard(chosen,teamNames,fixture.date)}/></div>}
      </div>}
    </>}
    <WeeklyPickRecap key={season} season={season} picks={picks} verifiedFinals={verifiedFinals} now={now}
      teamNames={teamNames} storageAvailable={storageAvailable}/>
  </section>;
}
