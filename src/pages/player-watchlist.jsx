import { useEffect, useMemo, useState } from "../ui/runtime.jsx";
import { ShareActions } from "../components/share-actions.jsx";
import { renderPlayerStockCard, signedMove, stockWatchDate, stockWatchMinutes } from "../cards/player-stock-watch.jsx";
import { withSeason } from "../analytics/archive.mjs";
import { playerSlugIndex } from "../routing/routes.mjs";
import { verifiedPlayerPath } from "../routing/social-routes.mjs";
import { T } from "../theme.mjs";
import { WATCHLIST_KEY, WATCHLIST_LIMIT, advanceWatchlist, decodeWatchlist, encodeWatchlist,
  watchlistIndex, watchlistRows, watchlistSelection } from "../data/player-watchlist.mjs";

function readInitial() {
  try { return {entries:decodeWatchlist(window.localStorage.getItem(WATCHLIST_KEY)), available:true}; }
  catch { return {entries:[], available:false}; }
}

export function usePlayerWatchlist({players, season, cacheMeta, currentSeason}) {
  const [initial] = useState(readInitial);
  const [entries, setEntries] = useState(initial.entries);
  const [storageAvailable, setStorageAvailable] = useState(initial.available);
  const index = useMemo(() => watchlistIndex(players,season),[players,season]);
  const slugIndex = useMemo(() => playerSlugIndex(players || []),[players]);
  const active = season === currentSeason && players?.length && cacheMeta?.season === season;
  useEffect(() => {
    if (active) setEntries(old => advanceWatchlist(old,index,cacheMeta,season));
  },[active,index,cacheMeta,season]);
  useEffect(() => {
    if (!storageAvailable || entries === initial.entries) return;
    try {
      if (entries.length) window.localStorage.setItem(WATCHLIST_KEY,encodeWatchlist(entries));
      else window.localStorage.removeItem(WATCHLIST_KEY);
    } catch { setStorageAvailable(false); }
  },[entries,initial,storageAvailable]);
  const rows = useMemo(() => active ? watchlistRows(entries,index,cacheMeta,season) : [],
    [active,entries,index,cacheMeta,season]);
  const selection = player => watchlistSelection(player,entries,index,season);
  return {
    rows, storageAvailable,
    stockPlayerUrl(player) {
      const path=verifiedPlayerPath(player,slugIndex);
      return path ? withSeason(path,season,{current:null}) : null;
    },
    isSaved: player => !!selection(player).entry,
    canSave: player => selection(player).canSave,
    toggle(player) {
      setEntries(old => {
        const {entry,canSave,keys,name} = watchlistSelection(player,old,index,season);
        if (entry) return old.filter(e => e.id !== entry.id);
        if (!canSave) return old;
        const next = [...old,{id:keys[0],keys,name,point:null}];
        return active ? advanceWatchlist(next,index,cacheMeta,season) : next;
      });
    },
    remove(id) { setEntries(old => old.filter(e => e.id !== id)); },
    full:entries.length >= WATCHLIST_LIMIT,
  };
}

const lineButton = {fontFamily:T.sans,fontSize:12,fontWeight:700,minHeight:44,
  border:`1px solid ${T.border}`,background:T.surface,color:T.ink,padding:"0 10px",cursor:"pointer"};

export function PlayerSaveButton({watchlist,player}) {
  if (!watchlist || !player) return null;
  const saved=watchlist.isSaved(player);
  if (!saved && !watchlist.canSave(player)) return watchlist.full
    ? <span style={{fontFamily:T.sans,fontSize:12,color:T.textDim}}>Watchlist full</span> : null;
  return <button type="button" aria-label={`Watchlist: ${player.name}`} aria-pressed={saved}
    onClick={()=>watchlist.toggle(player)} style={{...lineButton,background:saved?T.card:T.surface}}>
    <span aria-hidden="true" style={{color:T.accent,marginRight:5}}>{saved?"★":"☆"}</span>
    {saved?"Saved to Watchlist":"Save to Watchlist"}
  </button>;
}

export function PlayerWatchlist({watchlist,onPlayer,onBrowse}) {
  const [expanded,setExpanded] = useState(false);
  const rows=watchlist.rows;
  return <section aria-labelledby="watchlist-title" style={{margin:"14px 0 18px",padding:"10px 12px",background:T.surface,
    border:`1px solid ${T.border}`,borderTop:`2px solid ${T.ink}`,minWidth:0}}>
    <div style={{display:"flex",flexWrap:"wrap",alignItems:"baseline",justifyContent:"space-between",gap:"2px 10px"}}>
      <h2 id="watchlist-title" style={{fontFamily:T.display,fontSize:19,color:T.ink,margin:0}}>Player Watchlist</h2>
      {rows.length>0&&<span style={{fontFamily:T.mono,fontSize:10,color:T.textDim}}>{rows.length} saved</span>}
    </div>
    {!rows.length ? <>
      <p style={{fontFamily:T.sans,fontSize:12,color:T.textDim,marginTop:4}}>Star a player on their profile to keep their latest grade here.</p>
      {onBrowse&&<button type="button" onClick={onBrowse} style={{...lineButton,marginTop:8}}>Browse player ratings</button>}
    </> : <>
      <p style={{fontFamily:T.sans,fontSize:11,color:T.textDim,marginTop:4}}>Season grades · Changes since the last comparable refresh</p>
      <ul id="watchlist-players" style={{listStyle:"none",padding:0,margin:"6px 0 0"}}>
        {(expanded?rows:rows.slice(0,4)).map(row=>{
          const note=row.departed?"No longer on MLS roster":row.club || (row.player?"Current club unconfirmed":"Not in the current verified roster");
          return <li key={row.id} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto auto",alignItems:"center",
            gap:6,borderTop:`1px solid ${T.borderLt}`,minHeight:50}}>
            <div style={{minWidth:0,overflowWrap:"anywhere",padding:"3px 0"}}>
              {row.player ? <button type="button" onClick={()=>onPlayer(row.player)} style={{border:0,background:"none",
                fontFamily:T.display,fontWeight:700,color:T.ink,padding:0,cursor:"pointer",textAlign:"left",minHeight:44,maxWidth:"100%",overflowWrap:"anywhere"}}>
                {row.name}<span style={{display:"block",fontFamily:T.sans,fontWeight:400,fontSize:11,color:T.textDim}}>{note}</span>
              </button> : <>
                <span style={{fontFamily:T.display,fontWeight:700,color:T.ink}}>{row.name}</span>
                <span style={{display:"block",fontFamily:T.sans,fontSize:11,color:T.textDim}}>{note}</span>
              </>}
            </div>
            <div style={{fontFamily:T.mono,textAlign:"right",color:T.ink}}>
              <span aria-label={row.grade===null?"No season grade":`Season grade ${row.grade}${row.provisional?", provisional":""}`} style={{fontSize:15,fontWeight:700}}>{row.grade??"—"}</span>
              {row.provisional&&<small style={{display:"block",fontSize:9,color:T.textDim}}>PROV</small>}
              {row.delta!==null&&<small aria-label={`Grade change ${row.delta>0?"up":"down"} ${Math.abs(row.delta)}`} style={{display:"block",fontSize:11,color:row.delta>0?T.green:T.red}}>{row.delta>0?"+":""}{row.delta}</small>}
            </div>
            <button type="button" aria-label={`Remove ${row.name} from watchlist`} title="Remove from watchlist"
              onClick={()=>watchlist.remove(row.id)} style={{...lineButton,border:0,width:44,padding:0,fontSize:17,color:T.accent}}><span aria-hidden="true">★</span></button>
            {row.stockMove&&<StockWatchShare name={row.name} club={row.club} move={row.stockMove} url={watchlist.stockPlayerUrl?.(row.player)}/>}
          </li>;
        })}
      </ul>
      {rows.length>4&&<button type="button" aria-expanded={expanded} aria-controls="watchlist-players" onClick={()=>setExpanded(v=>!v)}
        style={{...lineButton,marginTop:4}}>{expanded?"Show fewer players":`Show all ${rows.length} saved players`}</button>}
    </>}
    {!watchlist.storageAvailable&&<p role="status" style={{fontFamily:T.sans,fontSize:11,color:T.textDim,marginTop:6}}>Your browser can’t save this list. Changes only last until you reload.</p>}
  </section>;
}

function StockWatchShare({name,club,move,url}) {
  const text=`${name}: ${move.from.grade} to ${move.to.grade} (${signedMove(move.delta)}) in the ${move.season} USA Footy Index. ${stockWatchDate(move.from.generated)}: ${stockWatchMinutes(move.from.minutes)}. ${stockWatchDate(move.to.generated)}: ${stockWatchMinutes(move.to.minutes)}.`;
  return <div aria-label={`Player Stock Watch: ${name}`} style={{gridColumn:"1 / -1",minWidth:0,padding:"0 0 8px"}}>
    <ShareActions url={url} title={`${name} · Player Stock Watch`} text={text} label="Share grade move"
      filename={name+" stock watch "+move.season}
      imageKey={JSON.stringify(move)} makeImage={()=>renderPlayerStockCard({name,club,move})}/>
  </div>;
}
