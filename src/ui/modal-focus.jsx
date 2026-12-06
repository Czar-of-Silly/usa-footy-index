import { useEffect, useRef } from "./runtime.jsx";

// A fixed panel needs a keyboard boundary as well as a visual backdrop.
const focusable = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
let locks=0;
let previousOverflow="";
function lockScroll() {
  if(locks++===0){previousOverflow=document.body.style.overflow;document.body.style.overflow="hidden";}
  return ()=>{if(--locks===0)document.body.style.overflow=previousOverflow;};
}

export function useModalFocus(open,onClose,preferInput=false) {
  const dialogRef=useRef(null);
  const closeRef=useRef(onClose);
  closeRef.current=onClose;
  useEffect(()=>{
    const dialog=dialogRef.current;
    if(!open||!dialog)return;
    const restore=document.activeElement;
    const unlock=lockScroll();
    const visible=()=>Array.from(dialog.querySelectorAll(focusable)).filter(el=>
      el.tabIndex>=0&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=="hidden");
    const first=()=>preferInput?dialog.querySelector("input:not([disabled])"):null;
    if(!dialog.contains(document.activeElement))(first()||visible()[0]||dialog).focus({preventScroll:true});
    function key(e) {
      if(e.defaultPrevented)return;
      if(e.key==="Escape"){e.preventDefault();closeRef.current?.();return;}
      if(e.key!=="Tab")return;
      const nodes=visible(), active=document.activeElement;
      if(!nodes.length){e.preventDefault();dialog.focus();return;}
      if(!nodes.includes(active)||(e.shiftKey?active===nodes[0]:active===nodes.at(-1))){
        e.preventDefault();(e.shiftKey?nodes.at(-1):nodes[0]).focus();
      }
    }
    document.addEventListener("keydown",key);
    return ()=>{
      document.removeEventListener("keydown",key);
      unlock();
      if(restore?.isConnected&&!dialog.contains(restore)&&(!document.querySelector('[role="dialog"][aria-modal="true"]')||!locks)){
        restore.focus({preventScroll:true});
      }
    };
  },[open,preferInput]);
  return dialogRef;
}
