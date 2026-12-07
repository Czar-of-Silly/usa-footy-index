// Refresh identity-checked estimates from the Transfermarkt dataset mirrors.
// A download check is not a valuation date. Use --cache-only to skip upstream.
const fs = require("fs");
const path = require("path");
const https = require("https");
const { gunzipSync } = require("node:zlib");
const { applyMarketValues, freshDate, validDate } = require("./src/data/market-values.js");
const { acceptMarketDownload, assertPublishedMarket } = require("./src/data/market-refresh-integrity.js");
const { requireFeedSeason } = require("./src/data/feed-season.js");

// Mirrors documented in dcaribou/transfermarkt-datasets.
const DATA_HOST = "https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data";
const PLAYERS_URL = DATA_HOST + "/players.csv.gz";
const VALUATIONS_URL = DATA_HOST + "/player_valuations.csv.gz";
const EUR_TO_USD = 1.10;        // update quarterly-ish
const MAX_AGE_DAYS = 6;         // re-download when the local store is older
const MLS_COMP = "MLS1";

const DATA_DIR = path.join(__dirname, "public", "data");
const MV_CACHE = path.join(DATA_DIR, "market-values-cache.json");
const MLS_CACHE = path.join(DATA_DIR, "mls-cache.json");

// ── tiny CSV parser (handles quoted fields with commas/newlines) ────────────
function parseCSV(text, onRow) {
  const rows = []; const emit = onRow || (row=>rows.push(row)); let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n") { row.push(field); field = ""; if (row.length > 1 || row[0] !== "") emit(row); row = []; }
      else if (ch !== "\r") field += ch;
    }
  }
  if (field !== "" || row.length) { row.push(field); emit(row); }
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
      let size = 0;
      res.on("data", (c) => {
        size += c.length;
        if (size > 32_000_000) res.destroy(new Error("download too large"));
        else chunks.push(c);
      });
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
    "current_club_name","contract_expiration_date","last_season","player_id"];
  const [iName,iComp,iMv,iClub,iX,iSeason,iId] = names.map(n=>head.indexOf(n));
  if ([iName,iComp,iMv,iClub,iId].some(i=>i<0)) throw new Error("unexpected CSV schema");
  const entries = [];
  for (const row of rows.slice(1)) {
    if (row[iComp] !== MLS_COMP) continue;
    const eur = Number(row[iMv]);
    if (!row[iName] || !row[iClub] || !Number.isFinite(eur) || eur <= 0) continue;
    entries.push({playerId:/^\d+$/.test(row[iId] || "") ? row[iId] : null,
      name:row[iName],club:row[iClub],mvEur:eur,mvUsd:Math.round(eur*EUR_TO_USD),
      contractExpiry:row[iX]?.slice(0,10)||null,lastSeason:row[iSeason]||null});
  }
  if (!entries.length) throw new Error("no usable MLS records");
  return entries;
}
// A summary is dated only when its amount agrees with the newest unambiguous
// value for the same provider ID in the independently published history.
function withValuationDates(entries, history, today) {
  const ids = new Set(entries.map(e=>e.playerId).filter(Boolean));
  const latest = new Map();
  let cols;
  parseCSV(history.toString("utf8").replace(/^\uFEFF/,""), row=>{
    if (!cols) {
      cols = ["player_id","date","market_value_in_eur"].map(name=>row.indexOf(name));
      if (cols.some(i=>i<0)) throw new Error("unexpected valuation history schema");
      return;
    }
    const [id,date,amount] = cols.map(i=>row[i]);
    if (!ids.has(id) || !validDate(date) || date>today) return;
    const value = Number(amount);
    const eur = Number.isFinite(value) && value>0 ? value : null;
    const existing = latest.get(id);
    if (!existing || existing.date<date) latest.set(id,{date,eur});
    else if (existing.date===date && existing.eur!==eur) latest.set(id,{date,eur:null});
  });
  if (!cols || !latest.size) throw new Error("valuation history has no usable MLS rows");
  return entries.map(e=>{
    const last = latest.get(e.playerId);
    return {...e,valuationAsOf:last && last.eur===e.mvEur ? last.date : null};
  });
}
const unzip = buf=>gunzipSync(buf,{maxOutputLength:100_000_000});
async function main() {
  const today = new Date().toISOString().slice(0,10);
  const season = requireFeedSeason().id;
  const cache = JSON.parse(fs.readFileSync(MLS_CACHE,"utf8"));
  let store = null;
  try {
    const saved = JSON.parse(fs.readFileSync(MV_CACHE,"utf8"));
    if (Array.isArray(saved.entries) && saved.entries.length) store = saved;
  } catch {}
  if (!process.argv.includes("--cache-only") &&
      (process.argv.includes("--force") || !freshDate(store?.historyCheckedAt,Date.now(),MAX_AGE_DAYS))) {
    try {
      const summary = fromCsv(unzip(await download(PLAYERS_URL)));
      const entries = withValuationDates(summary,unzip(await download(VALUATIONS_URL)),today);
      const next = acceptMarketDownload(store,entries,today,season,EUR_TO_USD);
      if (store && (store.season == null || store.season === season) && cache.season === season) {
        // Compare the competing snapshots on the same current roster. Even a
        // small loss inside aggregate tolerances must not erase an exact match.
        const preview = store => {
          const result = {season,players:cache.players.map(p=>({...p}))};
          applyMarketValues(result,store);
          return result;
        };
        assertPublishedMarket(preview(next),next,preview(store),store);
      }
      // Rename only after successful validation and write. Keep the on-disk
      // and in-memory accepted stores unchanged on any failure.
      const temp = MV_CACHE + "." + process.pid + ".tmp";
      try {
        fs.writeFileSync(temp,JSON.stringify(next,null,1));
        fs.renameSync(temp,MV_CACHE);
      } finally {
        fs.rmSync(temp,{force:true});
      }
      store = next;
    } catch(e) {
      console.warn("Market-value snapshot not accepted; applying last verified store only: "+e.message);
    }
  }
  const matched = applyMarketValues(cache,store);
  const json = JSON.stringify(cache);
  fs.writeFileSync(MLS_CACHE,json);
  fs.writeFileSync(path.join(DATA_DIR,`mls-cache-${season}.json`),json);
  const dated = cache.players.filter(p=>p.mv>0&&p.mvAsOf).length;
  console.log(`Applied ${matched} verified club/name estimates (${dated} individually dated; source checked ${store?.checkedAt ?? "unknown"})`);
}
if (require.main === module) main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports = {fromCsv,withValuationDates};
