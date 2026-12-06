const {test}=require("node:test");
const assert=require("node:assert/strict");
const {verifiedEdition}=require("../src/editorial/front-page-briefs.js");
const {reviewBriefs}=require("../src/editorial/review-briefs.js");
const cache=require("../public/data/mls-cache-2026.json");
const playoffs=require("../public/data/playoffs-2026.json");
const at=Date.parse("2026-12-06T05:00:00Z");

test("public edition is generated only from verified facts, not unsupported legacy copy",()=>{
  const output=verifiedEdition(cache,playoffs,[{headline:"No player ever pulled ahead",status:"approved"}],at);
  assert.deepEqual(output.map(a=>a.key),["results","assists","golden-boot"]);
  assert.equal(output[0].body,"New England Revolution 2–1 Columbus Crew.");
  assert.match(output[1].body,/Albert Rusnák.*13.*Cristian Espinoza.*13.*Evander.*13/);
  assert.ok(output.every(a=>a.editorialSource==="verified-data"&&a.status==="approved"));
  assert.ok(!output.some(a=>a.body.includes("pulled ahead")));
  assert.notEqual(output[0].created,cache.generated);
});

test("a second Claude call uses a schema, reviews supplied drafts, and returns metadata only",async()=>{
  const verified=[{key:"assists",headline:"3-way tie",dek:"",body:"All three ended at 13."}];
  const drafts=[{headline:"Tied all year",dek:"",body:"Nobody ever pulled ahead."}];
  const input={apiKey:"test",model:"test-model",verified,drafts};
  const verdicts=[{id:"assists",verdict:"supported",issue:""},{id:"draft-1",verdict:"unsupported",issue:"Season totals do not prove trends."}];
  const response=reviews=>({ok:true,json:async()=>({stop_reason:"end_turn",content:[{type:"text",text:JSON.stringify({reviews})}]})});
  const output=await reviewBriefs({...input,fetchImpl:async(url,options)=>{
    assert.equal(url,"https://api.anthropic.com/v1/messages");
    const request=JSON.parse(options.body);
    assert.deepEqual(request.output_config.format.schema.required,["reviews"]);
    assert.equal(JSON.parse(request.messages[0].content).submissions.length,2);
    assert.equal(request.tools,undefined);
    return response(verdicts);
  }});
  assert.deepEqual(output,verdicts);
  await assert.rejects(reviewBriefs({...input,fetchImpl:async()=>response([verdicts[0],verdicts[0]])}),/Invalid review coverage/);
  await assert.rejects(reviewBriefs({...input,fetchImpl:async()=>({ok:false,status:429})}),/HTTP 429/);
  await assert.rejects(reviewBriefs({...input,fetchImpl:async()=>({ok:true,json:async()=>({stop_reason:"max_tokens"})})}),/did not finish/);
});

test("a failed live review still replaces legacy prose with source-built briefs",t=>{
  const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{spawnSync}=require("node:child_process");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"usfi-copy-review-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const data=path.join(dir,"public","data");
  fs.mkdirSync(data,{recursive:true});
  fs.writeFileSync(path.join(data,"mls-cache.json"),JSON.stringify(cache));
  fs.writeFileSync(path.join(data,"playoffs-2026.json"),JSON.stringify(playoffs));
  const output=path.join(data,"articles.json");
  fs.writeFileSync(output,JSON.stringify([{headline:"Made-up streak",status:"approved"}]));
  const harness=path.join(dir,"simulate.cjs");
  fs.writeFileSync(harness,`Date.now=()=>${at};global.fetch=async()=>({ok:false,status:429});`);
  const r=spawnSync(process.execPath,["--require",harness,path.resolve(__dirname,"../generate-articles.js")],
    {cwd:dir,env:{...process.env,ANTHROPIC_API_KEY:"test-only"},encoding:"utf8"});
  assert.equal(r.status,0,r.stderr);
  const articles=JSON.parse(fs.readFileSync(output));
  assert.equal(articles.length,3);
  assert.ok(articles.every(a=>a.headline!=="Made-up streak"&&a.editorialSource==="verified-data"));
  const status=JSON.parse(fs.readFileSync(path.join(data,"article-gen-status.json")));
  assert.equal(status.review,"unavailable");
});
