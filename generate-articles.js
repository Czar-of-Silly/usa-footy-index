#!/usr/bin/env node
// Render the public homepage from verified scores and stats. Claude reviews the
// text as a second reader; it can never add copy or authorize a draft for publication.
const fs = require("node:fs");
const { CURRENT_SEASON, seasonConfig } = require("./src/season/catalog.js");
const { verifiedEdition } = require("./src/editorial/front-page-briefs.js");
const { reviewBriefs } = require("./src/editorial/review-briefs.js");

const dir="public/data";
const out=`${dir}/articles.json`;
const status=`${dir}/article-gen-status.json`;
const model=process.env.ANTHROPIC_REVIEW_MODEL||"claude-sonnet-4-6";
function read(path, fallback) {
  try { return JSON.parse(fs.readFileSync(path,"utf8")); } catch { return fallback; }
}

async function main() {
  const cache=read(`${dir}/mls-cache.json`,null);
  if(!cache) throw Error("Run from the repo root with a readable MLS cache.");
  const season=seasonConfig(cache.season??CURRENT_SEASON);
  if(!season) throw Error("Articles require a recognized season.");
  const data={...cache,season:season.id};
  const existing=read(out,[]);
  const previous=Array.isArray(existing)?existing:[];
  const candidates=verifiedEdition(data,read(`${dir}/playoffs-${season.id}.json`,null),previous);
  const goldenOnly=process.argv.includes("--golden-boot-only");
  const factsOnly=goldenOnly||process.argv.includes("--facts-only");
  const edition=goldenOnly?[...candidates.filter(a=>a.key==="golden-boot"),
    ...previous.filter(a=>a.season===season.id&&a.key!=="golden-boot"&&a.editorialSource==="verified-data")]:candidates;
  let review="skipped";
  let flagged=0;
  const apiKey=process.env.ANTHROPIC_API_KEY;
  if(!factsOnly&&apiKey&&edition.length) {
    try {
      // Only site data and our own editorial copy leave this process, never credential
      // values, user information, or private account data in the request body.
      const drafts=previous.filter(a=>a.editorialSource!=="verified-data"&&a.key!=="golden-boot").slice(0,5);
      const results=await reviewBriefs({apiKey,model,verified:edition,drafts});
      const declined=new Set(results.filter(r=>r.verdict==="unsupported").map(r=>r.id));
      flagged=declined.size;
      if(flagged) console.log(`Claude review flagged ${flagged} entries; generated prose is never published.`);
      // Use the review as a veto only where other verified briefs can fill the front page.
      // A bad response or a total veto falls back to the source-built edition.
      const cleared=edition.filter(a=>!declined.has(a.key));
      if(cleared.length) edition.splice(0,edition.length,...cleared);
      review="completed";
    } catch (error) {
      console.warn("Claude review unavailable; publishing verified-only briefs.");
      review="unavailable";
    }
  } else if(!factsOnly&&!apiKey) review="no-key";
  const next=JSON.stringify(edition,null,1)+"\n";
  if(fs.existsSync(out)===false||fs.readFileSync(out,"utf8")!==next)fs.writeFileSync(out,next);
  if(!goldenOnly)fs.writeFileSync(status,JSON.stringify({reason:"verified-facts",review,flagged,approved:edition.length,checkedAt:new Date().toISOString()}));
  console.log(`Editorial: ${edition.length} verified briefs; Claude review: ${review}.`);
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
