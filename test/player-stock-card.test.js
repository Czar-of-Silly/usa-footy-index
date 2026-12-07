const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const vm=require("node:vm");
const {buildSync}=require("esbuild");

test("Player Stock Watch PNG canvas includes both cumulative minutes and Eastern snapshot dates", async()=>{
  const source=buildSync({entryPoints:[path.join(__dirname,"../src/cards/player-stock-watch.jsx")],platform:"node",format:"cjs",bundle:true,write:false}).outputFiles[0].text;
  const lines=[];
  const ctx={
    fillRect(){},strokeRect(){},
    measureText(text){return {width:String(text).length*10};},
    fillText(text,x,y){lines.push({text:String(text),x,y});},
  };
  const card={getContext:type=>{assert.equal(type,"2d");return ctx;}};
  const module={exports:{}};
  vm.runInNewContext(source,{module,exports:module.exports,document:{createElement:()=>card}});
  const rendered=await module.exports.renderPlayerStockCard({name:"Leo Messi",club:"Inter Miami CF",move:{
    season:2026,delta:4,
    from:{generated:"2026-11-25T12:00:00Z",grade:95,minutes:2980},
    to:{generated:"2026-12-06T19:03:51.196Z",grade:99,minutes:3049},
  }});
  assert.deepEqual([rendered.width,rendered.height],[1200,630]);
  for(const value of ["Leo Messi","95","99","+4","2,980 season minutes","3,049 season minutes","Nov 25, 2026","Dec 6, 2026","MLS regular season"]){
    assert.ok(lines.some(line=>line.text.includes(value)),value);
  }
  assert.ok(lines.every(({x,y})=>x>=0&&x<=1200&&y>=0&&y<=630));
});
