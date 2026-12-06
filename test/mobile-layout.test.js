const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const source=file=>fs.readFileSync(path.resolve(__dirname,"..",file),"utf8");

test("phone-width grids and loading state can shrink without hiding page overflow",()=>{
  const app=source("src/app.jsx");
  assert.match(app,/isMobile\?"minmax\(0,1fr\)":"repeat\(3,minmax\(0,1fr\)\)",gap:24,marginBottom:30/);
  assert.match(app,/minmax\(min\(100%,320px\),1fr\)/);
  assert.match(app,/width:"min\(320px,100%\)"/);
  assert.match(app,/footer\{padding-bottom:calc\(82px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(app,/isMobile\?"minmax\(0,1fr\)":`repeat\(\$\{cp.length\},minmax\(0,1fr\)\)`/);
});

test("mobile search results and player dialog have keyboard-operable controls",()=>{
  const ui=source("src/components/ui.jsx"), player=source("src/components/player-modal.jsx");
  assert.match(ui,/res\.map\(\(p,i\)=><button type="button"/);
  assert.match(ui,/role="status"[^>]+>No matching players or teams/);
  assert.match(player,/role="dialog" aria-modal="true" aria-label=\{p\.name\+" player profile"\}/);
  assert.match(player,/aria-label="Close player profile"/);
  assert.match(player,/tabIndex=\{0\} role="region" aria-label="Match log rows/);
});

test("known aliases still resolve; unknown and malformed routes do not silently open Home",async()=>{
  const {sectionForPath,decodeRouteSegment}=await import("../src/routing/routes.mjs");
  assert.equal(sectionForPath("/"),"front");
  assert.equal(sectionForPath("/table"),"rankings");
  assert.equal(sectionForPath("/nonsense-page"),"not-found");
  assert.equal(sectionForPath("/players/anything/extra"),"not-found");
  assert.equal(decodeRouteSegment("%E0%A4%A"),null);
  assert.equal(decodeRouteSegment("leo%2Dmessi"),"leo-messi");
});
