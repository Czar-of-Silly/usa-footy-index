const { seasonLocalDay } = require("../data/feed-season.js");
const { leagueMatches, ROUNDS } = require("../data/playoffs.js");
const { goldenBootBrief } = require("./golden-boot.js");

const list = a => new Intl.ListFormat("en").format(a);
const dateLabel = day => new Intl.DateTimeFormat("en-US", {month:"short", day:"numeric", timeZone:"UTC"}).format(new Date(day + "T12:00:00Z"));
const integer = v => Number.isSafeInteger(v) && v >= 0;
const count = v => typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v;
const mark = (key, kicker, headline, dek, body, created) => ({key,kicker,headline,dek,body,created,status:"approved",editorialSource:"verified-data"});

function verifiedEdition(cache, playoffs, previous = [], now = Date.now()) {
  const clubs = new Map((cache.standings || []).filter(s => s.team && s.name).map(s => [s.team,s.name]));
  const season = cache.season;
  const latest = []; const seen = new Set();
  const collect = (matches, postseason) => {
    for(const g of matches) {
      if(!g?.id || seen.has(String(g.id)) || g.completed !== true || !clubs.has(g.home) || !clubs.has(g.away) || g.home===g.away) continue;
      const t = Date.parse(g.date), hs = count(g.homeScore), as = count(g.awayScore);
      if(!Number.isFinite(t) || t>now || t<now-7*864e5 || !integer(hs) || !integer(as)) continue;
      if(postseason && (!ROUNDS[g.round] || ![g.home,g.away].includes(g.winner))) continue;
      seen.add(String(g.id));
      latest.push({...g,hs,as,day:seasonLocalDay(g.date),postseason,ts:t});
    }
  };
  if(playoffs?.season===season && Array.isArray(playoffs.games)) collect(playoffs.games,true);
  collect(leagueMatches(cache.matches,season),false);
  latest.sort((a,b)=>b.ts-a.ts || String(a.id).localeCompare(String(b.id)));
  const editions=[];
  const first=latest[0];
  if(first) {
    const sameDay=latest.filter(g=>g.day===first.day&&g.postseason===first.postseason);
    const games=sameDay.slice(0,4);
    const date=dateLabel(first.day), label=first.postseason?"Playoff":"Regular-season";
    const headline=`${label} results · ${date}`;
    const dek=`${sameDay.length} verified final ${sameDay.length===1?"score":"scores"} on ${date} (Eastern time).`;
    const body=games.map(g=>{
      const pens=g.postseason&&integer(g.homePens)&&integer(g.awayPens)?` (${clubs.get(g.winner)} wins on penalties, ${Math.max(g.homePens,g.awayPens)}–${Math.min(g.homePens,g.awayPens)})`:"";
      return `${clubs.get(g.home)} ${g.hs}–${g.as} ${clubs.get(g.away)}${pens}.`;
    }).join(" ");
    // Preserve the game timestamp so regenerating last week's score makes no old score fresh.
    editions.push(mark("results", "Matchday · Final scores", headline, dek, body, new Date(first.ts).toISOString()));
  }
  const publishedAt=Number.isFinite(Date.parse(cache.generated))?cache.generated:new Date(now).toISOString();
  // Legacy 2024/25 cache assists were synthesized. Current cache rows without an explicit
  // provenance label use its known real-assist source; rows marked unknown never rank.
  if(season===2026) {
    const known=(cache.players||[]).filter(p=>p.n && p.assistSrc!=="unknown" && integer(p.as)&&p.as>0);
    if(known.length) {
      const max=Math.max(...known.map(p=>p.as));
      const leaders=known.filter(p=>p.as===max).sort((a,b)=>a.n.localeCompare(b.n,"en"));
      const dek=`${list(leaders.map(p=>p.n))} ${leaders.length===1?"leads":"share the lead"} with ${max} regular-season primary assists.`;
      const body=leaders.map(p=>`${p.n}${clubs.has(p.t)?` (${clubs.get(p.t)})`:""}: ${max}`).join("; ")+". Only primary assists are counted. MLS headline totals can also include secondary assists.";
      editions.push(mark("assists","Stat race · Primary assists",leaders.length>1?`${leaders.length}-way tie at ${max} primary assists`:`${leaders[0].n} leads with ${max} primary assists`,dek,body,publishedAt));
    }
  }
  const goal=goldenBootBrief(cache,previous.find(a=>a.key==="golden-boot"),publishedAt);
  if(goal) editions.push({...goal,editorialSource:"verified-data"});
  return editions.map(a=>({...a,season}));
}

module.exports = {verifiedEdition};
