// fetch-market-values.js
// Market values for the Trade Machine, sourced from the community-maintained
// Transfermarkt dataset (dcaribou/transfermarkt-datasets, published on Kaggle,
// refreshed ~weekly by THEIR CI — no scraping, no auth, no IP blocks).
//
// What it does:
//   1. Downloads players.csv (public, unauthenticated) — skipped if the local
//      market-values-cache.json is fresher than MAX_AGE_DAYS.
//   2. Filters to MLS clubs, converts EUR -> USD.
//   3. Verifies unique full names within the same club and writes `mv`
//      (plus `contractExpiry`) onto each matched player.
//   4. Writes public/data/market-values-cache.json (the standalone store, so
//      daily fetch-data rebuilds can re-apply without re-downloading).
//
// Run AFTER fetch-data.js (daily is fine — download only happens when stale).
// Usage: node fetch-market-values.js [--force]   (--force re-downloads)

const fs = require("fs");
const path = require("path");
const https = require("https");
const { applyMarketValues, freshDate } = require("./src/data/market-values.js");
const { requireFeedSeason } = require("./src/data/feed-season.js");

const CSV_URL = "https://www.kaggle.com/api/v1/datasets/download/davidcariboo/player-scores/players.csv";
const EUR_TO_USD = 1.10;        // update quarterly-ish
const MAX_AGE_DAYS = 6;         // re-download when the local store is older
const MLS_COMP = "MLS1";

const DATA_DIR = path.join(__dirname, "public", "data");
const MV_CACHE = path.join(DATA_DIR, "market-values-cache.json");
const MLS_CACHE = path.join(DATA_DIR, "mls-cache.json");

// ── tiny CSV parser (handles quoted fields with commas/newlines) ────────────
function parseCSV(text) {
  const rows = []; let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n") { row.push(field); field = ""; if (row.length > 1 || row[0] !== "") rows.push(row); row = []; }
      else if (ch !== "\r") field += ch;
    }
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// ── download with redirect-following ─────────────────────────────────────────
function download(url, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 5) return reject(new Error("too many redirects"));
    const request = https.get(url, { headers: { "User-Agent": "usfootyindex/1.0" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume(); return resolve(download(new URL(res.headers.location,url).href, depth + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error("HTTP " + res.statusCode)); }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve(Buffer.concat(chunks)));
      res.on("error", reject);
    }).on("error", reject);
    request.setTimeout(15000, ()=>request.destroy(new Error("download timed out")));
  });
}

function fromCsv(buf) {
  const rows = parseCSV(buf.toString("utf8").replace(/^﻿/,""));
  const head = rows[0] || [];
  const names = ["name","current_club_domestic_competition_id","market_value_in_eur",
    "current_club_name","contract_expiration_date","last_season"];
  const [iName,iComp,iMv,iClub,iX,iSeason] = names.map(n=>head.indexOf(n));
  if ([iName,iComp,iMv,iClub].some(i=>i<0)) throw new Error("unexpected CSV schema");
  const entries = [];
  for (const row of rows.slice(1)) {
    if (row[iComp] !== MLS_COMP) continue;
    const eur = Number(row[iMv]);
    if (!row[iName] || !row[iClub] || !Number.isFinite(eur) || eur <= 0) continue;
    entries.push({name:row[iName],club:row[iClub],mvEur:eur,mvUsd:Math.round(eur*EUR_TO_USD),
      contractExpiry:row[iX]?.slice(0,10)||null,lastSeason:row[iSeason]||null});
  }
  if (!entries.length) throw new Error("no usable MLS records");
  return entries;
}
async function main() {
  const today = new Date().toISOString().slice(0,10);
  let store = null;
  try {
    const saved = JSON.parse(fs.readFileSync(MV_CACHE,"utf8"));
    if (Array.isArray(saved.entries) && saved.entries.length) store = saved;
  } catch {}
  if (!process.argv.includes("--cache-only") &&
      (process.argv.includes("--force") || !freshDate(store?.checkedAt || store?.asOf,Date.now(),MAX_AGE_DAYS))) {
    try {
      const entries = fromCsv(await download(CSV_URL));
      const signature = rows=>rows.map(row=>JSON.stringify([row.name,row.club,row.mvEur,row.contractExpiry,row.lastSeason])).sort().join("\n");
      // Re-downloading identical estimates verifies connectivity, not fresher valuations.
      const unchanged = store && signature(store.entries) === signature(entries);
      store = {asOf:unchanged ? store.asOf : today,checkedAt:today,
        source:"dcaribou/transfermarkt-datasets (Kaggle)",eurToUsd:EUR_TO_USD,count:entries.length,entries};
      fs.writeFileSync(MV_CACHE,JSON.stringify(store,null,1));
      console.log(unchanged ? "Verified unchanged market values" : "Refreshed market-value dataset");
    } catch(e) {
      console.warn("Market-value download failed; applying last verified store only: "+e.message);
    }
  }
  const cache = JSON.parse(fs.readFileSync(MLS_CACHE,"utf8"));
  const season = requireFeedSeason().id;
  const matched = applyMarketValues(cache,store);
  const json = JSON.stringify(cache);
  fs.writeFileSync(MLS_CACHE,json);
  fs.writeFileSync(path.join(DATA_DIR,`mls-cache-${season}.json`),json);
  console.log(`Applied ${matched} verified club/name estimates (dataset date: ${store?.asOf ?? "unavailable"})`);
}
if (require.main === module) main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports = {fromCsv};
