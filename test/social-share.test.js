const {test} = require("node:test");
const assert = require("node:assert/strict");
const helpers=import("../src/cards/social-share.mjs");
const png=()=>new Blob(["PNG fixture"],{type:"image/png"});

test("links target the canonical public origin and preserve exact comparison or season routes",async()=>{
  const {publicShareUrl}=await helpers;
  const path="/compare?players=lionel-messi%2Cluis-suarez&season=2025#who-starts";
  assert.equal(publicShareUrl(path),"https://usfootyindex.com"+path);
  assert.equal(publicShareUrl("https://usfootyindex.com/players/lionel-messi"),"https://usfootyindex.com/players/lionel-messi");
  for (const link of [undefined,"https://preview.pages.dev/compare","javascript:alert(1)","//evil.test/","/\\evil.test/","https://usfootyindex.com@evil.test/","/\n/evil.test/"]) assert.equal(publicShareUrl(link),null,link);
});

test("prepares real nonempty PNG blobs from PNG or canvas without generating them twice",async()=>{
  const {prepareShareImage,pngFilename}=await helpers;
  const blob=png();
  assert.equal(await prepareShareImage(()=>Promise.resolve(blob)),blob);
  let calls=0;
  assert.equal(await prepareShareImage(()=>({toBlob(done,mime){calls++;assert.equal(mime,"image/png");done(blob);}})),blob);
  assert.equal(calls,1);
  await assert.rejects(prepareShareImage(()=>({toBlob: done=>done(null)})),/PNG/);
  await assert.rejects(prepareShareImage(()=>new Blob(["jpeg"],{type:"image/jpeg"})),/PNG/);
  assert.equal(pngFilename(" Álvaro / Suárez vs. Rossi.PNG"),"alvaro-suarez-vs-rossi.png");
  assert.equal(pngFilename("!!!"),"usa-footy-index.png");
});

test("file sharing only uses advertised file support, and retains a separate link for apps that accept only files",async()=>{
  const {fileShareData,linkShareData}=await helpers;
  const details={url:"/compare?players=a%2Cb",title:"Who starts?",text:"Pick your starter.",filename:"Who starts.png"};
  const complete=fileShareData({share(){},canShare:()=>true},png(),details);
  assert.equal(complete.url,"https://usfootyindex.com/compare?players=a%2Cb");
  assert.equal(complete.files[0].name,"who-starts.png");
  const filesOnly=fileShareData({share(){},canShare:data=>Boolean(data.files&&!data.url)},png(),details);
  assert.deepEqual(Object.keys(filesOnly),["files"]);
  assert.equal(fileShareData({share(){}},png(),details),null);
  assert.equal(fileShareData({share(){},canShare:()=>false},png(),details),null);
  assert.equal(linkShareData({share(){}},details).url,complete.url);
  assert.equal(linkShareData({share(){},canShare(){throw new Error("blocked");}},details),null);
});

test("native share starts synchronously and cancellation never causes a fallback send",async()=>{
  const {startNativeShare}=await helpers;
  const data={url:"https://usfootyindex.com/power-rankings"};
  const calls=[];
  const result=startNativeShare({share(value){calls.push(value);return Promise.reject({name:"AbortError"});}},data);
  assert.deepEqual(calls,[data]);
  assert.equal(await result,"cancelled");
  assert.deepEqual(calls,[data]);
  assert.equal(await startNativeShare({share(){throw new Error("blocked");}},data),"failed");
  assert.equal(await startNativeShare({},data),"unavailable");
});

test("download uses a temporary blob URL with a safe PNG filename",async()=>{
  const {downloadShareImage}=await helpers;
  const image=png(), events=[];
  const a={click(){events.push(["click",this.href,this.download]);},remove(){events.push(["remove"]);}};
  downloadShareImage(image,"Wíde card.png",{
    URL:{createObjectURL(blob){assert.equal(blob,image);return "blob:preview";},revokeObjectURL(url){events.push(["revoke",url]);}},
    document:{body:{appendChild(element){assert.equal(element,a);events.push(["append"]);}},createElement(tag){assert.equal(tag,"a");return a;}},
    setTimeout(fn,time){assert.ok(time>=1000);fn();},
  });
  assert.deepEqual(events,[["append"],["click","blob:preview","wide-card.png"],["remove"],["revoke","blob:preview"]]);
});
