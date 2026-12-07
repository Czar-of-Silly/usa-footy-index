#!/usr/bin/env node
// Offline, reproducible diagnostic against a single published full-season ledger.
// No next-fixture claims and no fitting or tuning against scored matches.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { verifiedRegularSeasonResults } = require("../src/data/regular-season-results.js");

async function main(){
  const { backtestOpponentScout } = await import("../src/analytics/opponent-scout.mjs");
  const season=2026;
  const read=name=>JSON.parse(readFileSync(join(__dirname,"..","public","data",name),"utf8"));
  const { standings }=read(`mls-cache-${season}.json`);
  const ledger=verifiedRegularSeasonResults(read(`regular-season-results-${season}.json`),season,standings);
  if(!ledger) throw new Error("Regular-season scores do not reconcile with verified standings.");
  const result=backtestOpponentScout(ledger);
  if(!result.scored) throw new Error("No eligible historical fixtures.");
  console.log(JSON.stringify({
    season, sample:"Single-season historical replay; no playoff or future-season validation.",
    cutoff:"Only verified finals with kickoffs at least 24 hours before the target match.",
    model:"Independent Poisson goals; venue-specific league means and 10-game shrinkage; 150 league finals / 10 per club minimum.",
    baseline:"Expanding league home/draw/away frequency with one pseudo-observation per outcome.",
    display:"Qualitative only; probabilities have not been validated on independent seasons.",
    ...result,
  },null,2));
}

main().catch(error=>{console.error(error);process.exitCode=1;});
