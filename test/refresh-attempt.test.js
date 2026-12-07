const {test}=require("node:test"), assert=require("node:assert/strict");
const {seasonConfig}=require("../src/season/catalog.js");
const season=seasonConfig(2026);
const wire=async()=>import("../src/data/refresh-attempt.mjs");
const run=(props={})=>({ id:37, path:".github/workflows/update-data.yml", event:"schedule", head_branch:"main", status:"completed",
  conclusion:"failure", created_at:"2026-12-09T11:00:00Z", run_started_at:"2026-12-09T11:02:00Z", ...props });
const packet=(...runs)=>({workflow_runs:runs});

test("only the latest actual main data-refresh attempt can contradict the published snapshot",async()=>{
  const {latestRefreshAttempt,latestAttemptWarning,runPage}=await wire();
  const output=latestRefreshAttempt(packet(
    run({id:42,path:".github/workflows/refresh-playoffs.yml",created_at:"2026-12-10T11:00:00Z",run_started_at:"2026-12-10T11:02:00Z"}),
    run({id:40,head_branch:"preview",conclusion:"success"}),
    run({id:39,event:"push",conclusion:"success"}),
    run({id:36,run_started_at:"2026-12-06T11:03:00Z",conclusion:"success"}),
    run({id:38,event:"workflow_dispatch"})
  ),season);
  assert.deepEqual(output,{available:true,attempt:{id:38,state:"failed",at:"2026-12-09T11:02:00Z"}});
  assert.match(latestAttemptWarning(output.attempt,"2026-12-06T12:00:00Z"),/failed.*last verified data/i);
  assert.equal(latestAttemptWarning(output.attempt,"2026-12-09T11:05:00Z"),null);
  assert.equal(latestAttemptWarning({...output.attempt,at:"invalid"},"2026-12-09T11:05:00Z"),null);
  assert.equal(runPage(output.attempt),"https://github.com/Czar-of-Silly/usa-footy-index/actions/runs/38");
});

test("passed workflow, queued run, and unavailable status are distinct",async()=>{
  const {latestRefreshAttempt,verifiedAttemptResponse,attemptLabel,latestAttemptWarning}=await wire();
  const passed=latestRefreshAttempt(packet(run({conclusion:"success"})),season).attempt;
  assert.equal(attemptLabel(passed),"Workflow passed");
  assert.equal(latestAttemptWarning(passed,"2026-12-06T12:00:00Z"),null);
  const queued=latestRefreshAttempt(packet(run({status:"queued",conclusion:null,run_started_at:null})),season).attempt;
  assert.equal(attemptLabel(queued),"Queued");
  assert.equal(queued.at,"2026-12-09T11:00:00Z");
  assert.deepEqual(latestRefreshAttempt(packet(run({run_started_at:"2025-12-09T11:02:00Z"})),season),{available:true,attempt:null});
  const unavailable={available:false,attempt:null};
  assert.deepEqual(latestRefreshAttempt(packet(run({conclusion:"unrecognized",status:"completed"})),season),unavailable);
  assert.deepEqual(verifiedAttemptResponse({available:true,attempt:{id:"javascript:alert()",at:queued.at,state:"passed"}}),unavailable);
});

test("public status API caches the normalized route and sends neither viewer data nor secrets upstream",async()=>{
  const endpoint=await import("../functions/api/refresh-status.js");
  const oldFetch=globalThis.fetch, oldCache=globalThis.caches;
  try{
    const cached=new Map(), scheduled=[];
    globalThis.caches={default:{
      match:async key=>cached.get(key.url)?.clone(),
      put:async(key,data)=>cached.set(key.url,data.clone()),
    }};
    let n=0;
    globalThis.fetch=async(url,opts)=>{
      n++;
      assert.equal(url,"https://api.github.com/repos/Czar-of-Silly/usa-footy-index/actions/workflows/update-data.yml/runs?branch=main&per_page=10");
      assert.equal(opts.headers.Authorization,undefined);
      return Response.json(packet(run()));
    };
    const call=q=>endpoint.onRequestGet({
      request:new Request("https://usfootyindex.com/api/refresh-status?q="+q,{headers:{Cookie:"do-not-forward"}}),
      waitUntil:p=>scheduled.push(p),
    });
    const first=await call("one");
    assert.equal(first.status,200);
    assert.deepEqual(await first.json(),{available:true,attempt:{id:37,state:"failed",at:"2026-12-09T11:02:00Z"}});
    await Promise.all(scheduled);
    assert.equal((await (await call("two")).json()).attempt.id,37);
    assert.equal(n,1);
    cached.clear();
    globalThis.fetch=async()=>new Response("",{status:429});
    assert.deepEqual(await (await call("three")).json(),{available:false,attempt:null});
    await Promise.all(scheduled);
  }finally{
    globalThis.fetch=oldFetch;
    if(oldCache===undefined) delete globalThis.caches;else globalThis.caches=oldCache;
  }
});
