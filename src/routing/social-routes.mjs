// Share routes are constructed from the currently loaded index, not from the address bar.
export function verifiedPlayerPath(player,index) {
  const slug=index?.toSlug?.[player?.id];
  return slug && index.fromSlug[slug]?.id===player.id ? "/players/"+slug : null;
}

export function comparePath(players,index) {
  if (!players.length || players.length>3 || new Set(players.map(p=>p.id)).size!==players.length) return null;
  const paths=players.map(p=>verifiedPlayerPath(p,index));
  return paths.every(Boolean) ? "/compare?players="+paths.map(p=>p.slice("/players/".length)).join(",") : null;
}

export function resolveCompareSelection(raw,index) {
  const selected=new Map();
  const slugs=(typeof raw==="string"?raw:"").split(",",12);
  for (const s of slugs) {
    const player=index?.fromSlug?.[s.trim()];
    if (!player?.rated || selected.has(player.id)) continue;
    selected.set(player.id,player);
    if (selected.size===3) break;
  }
  return [...selected.values()];
}

export function listedPowerGroup(value,options) {
  return options.some(o=>(Array.isArray(o)?o[0]:o)===value) ? value : "All";
}

export function powerSharePath(group) {
  return "/power-rankings"+(group&&group!=="All"?"?group="+encodeURIComponent(group):"");
}
