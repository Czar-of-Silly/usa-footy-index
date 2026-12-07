import { useMemo, useRef, useState } from "../ui/runtime.jsx";
import { T } from "../theme.mjs";
import { downloadShareImage, fileShareData, linkShareData, prepareShareImage, publicShareUrl, startNativeShare } from "../cards/social-share.mjs";

export function ShareActions({url,title,text,filename,makeImage,label="Share",imageKey}) {
  const canonical = publicShareUrl(url);
  if (!canonical && !makeImage) return null;
  return <SharePanel key={JSON.stringify([canonical,filename,title,imageKey])} url={canonical}
    title={title} text={text} filename={filename} makeImage={makeImage} label={label}/>;
}

function SharePanel({url,title,text,filename,makeImage,label}) {
  const control = {
    minHeight:44, minWidth:44, maxWidth:"100%", cursor:"pointer", fontFamily:T.sans, fontSize:12,
    fontWeight:700, background:T.surface, color:T.ink, border:`1px solid ${T.border}`, padding:"6px 10px",
    display:"inline-flex", gap:6, alignItems:"center", justifyContent:"center", overflowWrap:"anywhere",
  };
  const group = {
    padding:8, display:"flex", flexWrap:"wrap", gap:6, minWidth:0, marginTop:5,
    alignItems:"center", background:T.card, border:`1px solid ${T.border}`,
  };
  const help = {
    flex:"1 1 100%", minWidth:0, fontFamily:T.sans, fontSize:12, color:T.textDim, overflowWrap:"anywhere",
  };

  const [open,setOpen]=useState(false), [loading,setLoading]=useState(false);
  const [image,setImage]=useState(null), [status,setStatus]=useState(""), [showLink,setShowLink]=useState(false);
  const preparing=useRef(0), sharing=useRef(false), toggle=useRef(null);
  const options=React.useId();
  const native=globalThis.navigator;
  const details={url,title,text,filename};
  const link=linkShareData(native,details);
  const file=useMemo(()=>fileShareData(native,image,{url,title,text,filename}),[native,image,url,title,text,filename]);

  function close() {
    preparing.current++;
    setOpen(false); setLoading(false); setStatus(""); setShowLink(false); setImage(null);
  }
  function switchPanel() {
    if (open) { close(); return; }
    setOpen(true);
    if (!makeImage) return;
    const request=++preparing.current;
    setLoading(true);
    prepareShareImage(makeImage).then(blob=>{
      if (request === preparing.current) { setImage(blob); setLoading(false); }
    },()=>{
      if (request === preparing.current) {
        setLoading(false);
        setStatus(url?"Couldn’t prepare the image. You can still share the link.":"Couldn’t prepare the image.");
      }
    });
  }
  async function share(data) {
    if (sharing.current) return;
    sharing.current=true;
    const request=preparing.current;
    setStatus("");
    const result=await startNativeShare(native,data);
    sharing.current=false;
    if (request !== preparing.current) return;
    if (result==="cancelled") setStatus("Share canceled.");
    else if (result==="failed"||result==="unavailable") setStatus(url?"Couldn’t open sharing. Try Copy link.":image?"Couldn’t open sharing. Try Download image.":"Couldn’t open sharing.");
    else setStatus("Share handed off.");
  }
  async function copy() {
    const request=preparing.current;
    setStatus("");
    try {
      await native.clipboard.writeText(url);
      if (request !== preparing.current) return;
      setShowLink(false); setStatus("Link copied.");
    } catch {
      if (request !== preparing.current) return;
      setShowLink(true); setStatus("Automatic copying isn’t available. Select and copy the link below.");
    }
  }
  function download() {
    try { downloadShareImage(image,filename); setStatus("Image download requested."); }
    catch { setStatus("Couldn’t download the image."); }
  }

  return <div style={{minWidth:0,maxWidth:"100%"}} onKeyDown={e=>{
    if (open&&e.key==="Escape") { e.preventDefault(); e.stopPropagation(); close(); toggle.current?.focus(); }
  }}>
    <button type="button" ref={toggle} aria-expanded={open} aria-controls={options} style={control} onClick={switchPanel}>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 16V3m-5 5 5-5 5 5M5 13v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>
      </svg>{label}
    </button>
    <div id={options} hidden={!open}>
      {open&&<div role="group" aria-label="Share options" style={group}>
        {file&&<button type="button" onClick={()=>share(file)} style={control}>Share card</button>}
        {link&&<button type="button" onClick={()=>share(link)} style={control}>Share link</button>}
        {url&&<button type="button" onClick={copy} style={control}>Copy link</button>}
        {makeImage&&(loading||image)&&<button type="button" disabled={!image} onClick={download} style={{...control,cursor:image?"pointer":"default"}}>
          {loading?"Preparing image…":"Download image"}
        </button>}
        <div role="status" aria-live="polite" style={status?help:{position:"absolute",width:1,height:1,overflow:"hidden",clipPath:"inset(50%)"}}>{status}</div>
        {showLink&&<input aria-label="Link to copy" readOnly value={url} onFocus={e=>e.target.select()}
          style={{...help,boxSizing:"border-box",minHeight:44,padding:"6px 8px",background:T.surface,border:`1px solid ${T.border}`}}/>}
      </div>}
    </div>
  </div>;
}
