// fetch-mls-stats.js
// Layer 2b: Official MLS (Opta) player statistics from the public stats-api.
// This REPLACES Sofascore. It works from datacenter IPs (incl. GitHub Actions),
// is the official league feed, and is keyed by player_id == sportecId — the same
// ID already on every player in rosters-cache.json — so stats join by ID, not
// fuzzy name matching.
//
// Output: public/data/stats-cache.json
//   { meta: {...}, players: { "MLS-OBJ-xxxxx": { ...flattened stats } } }
//
// Each player record = all base fields + advanced_stats (flattened, adv_*
// prefix to avoid collisions) + GK fields. Downstream (fetch-data.js) joins
// these onto the player cache by sportecId.
//
// Use the catalog’s explicitly selected season and its verified Opta ID.

const fs = require("fs");
const path = require("path");
const https = require("https");
const { MLS_REGULAR_SEASON } = require("./src/data/current-scoring.js");
const { requireFeedSeason, isOptaSeasonRow } = require("./src/data/feed-season.js");
const SEASON = requireFeedSeason();
const { optaGradeStint } = require("./src/data/opta-season-stats.js");

// ─── Config ──────────────────────────────────────────────────────────────
const HOST = "stats-api.mlssoccer.com";
const COMPETITION = MLS_REGULAR_SEASON;          // MLS Regular Season
const SEASON_ID = SEASON.providers.opta.seasonId;
const PER_PAGE = 500;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const OUT = path.join(__dirname, "public", "data", "stats-cache.json");

// ─── HTTP (browser-like UA; no proxy needed — datacenter IPs are fine here) ──
function getJSON(urlPath) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: HOST, port: 443, path: urlPath, method: "GET",
      headers: {
        "User-Agent": UA,
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        "Origin": "https://www.mlssoccer.com",
        "Referer": "https://www.mlssoccer.com/",
      },
    }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString();
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} ${urlPath} :: ${body.slice(0,120)}`));
        try { resolve(JSON.parse(body)); } catch (e) { reject(new Error(`JSON parse fail: ${e.message}`)); }
      });
    });
    req.on("error", reject);
    req.setTimeout(30000, () => { req.destroy(new Error("timeout")); });
    req.end();
  });
}

// Flatten one player_statistics object: base fields + advanced_stats (adv_ prefix).
function flatten(p) {
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === "advanced_stats") {
      if (v && typeof v === "object") {
        for (const [ak, av] of Object.entries(v)) {
          if (ak === "goalkeeper") continue; // dup of base goal_keeper
          out["adv_" + ak] = av;
        }
      }
    } else if (k === "xg_rankings") {
      // keep season xG + rank if present (handy, compact)
      if (v && v.season) {
        out.xg_rank_season = v.season.rank ?? null;
        out.x_goals_model = v.season.x_goals ?? null;
      }
    } else {
      out[k] = v;
    }
  }
  return out;
}

async function main() {
  console.log("  USFI — MLS Official Stats Fetcher (Opta via stats-api)");
  console.log("  https://stats-api.mlssoccer.com — no proxy, official feed");
  console.log("  ───────────────────────────────────────────────────────");
  console.log(`  Season: ${SEASON_ID} · Competition: ${COMPETITION}`);

  const base = `/statistics/players/competitions/${COMPETITION}/seasons/${SEASON_ID}`;
  const players = {};
  const scoringStints = {};
  let token = null, page = 0, totalRaw = 0;
  const seenCursors = new Set();

  while (true) {
    page++;
    let urlPath = `${base}?per_page=${PER_PAGE}`;
    if (token) urlPath += `&page_token=${encodeURIComponent(token)}`;
    let data;
    try {
      data = await getJSON(urlPath);
    } catch (e) {
      console.log(`  ✗ page ${page} failed: ${e.message}`);
      throw e;
    }
    const meta = data.stats_info;
    if (!isOptaSeasonRow(meta, SEASON) || !Array.isArray(data.player_statistics)) {
      throw new Error("Unexpected competition, season or player stats payload");
    }
    const arr = data.player_statistics;
    let newCount = 0;
    for (const p of arr) {
      totalRaw++;
      if (!isOptaSeasonRow(p, SEASON)) throw new Error("Out-of-scope Opta player row");
      const id = p.player_id;
      if (!id) continue;
      // The API emits one row per player/club. Keep each scoring stint; the
      // original first row still serves the other, non-additive fields.
      const { player_id, team_id, competition_id, season_id, season, goals, assists } = p;
      const { fouls_sum, cards_yellow, cards_yellow_red, cards_red, matches_played } = p;
      const flat=flatten(p);
      (scoringStints[id] ||= []).push({ player_id, team_id, competition_id, season_id, season, goals, assists,
        fouls_sum, cards_yellow, cards_yellow_red, cards_red, matches_played,
        adv_difficult_passes: p.advanced_stats?.difficult_passes, nutmegs: p.nutmegs,
        passes_sum:p.passes_sum, passes_successful_sum:p.passes_successful_sum,
        shots_at_goal_sum:p.shots_at_goal_sum, shots_on_target:p.shots_on_target,
        ...optaGradeStint(flat) });
      if (players[id]) continue;
      players[id] = flat;
      newCount++;
    }
    console.log(`  page ${page}: +${newCount} new (page had ${arr.length}) · total ${Object.keys(players).length}`);
    token = data.next_page_token || null;
    if (!token) break;
    if (seenCursors.has(token) || page >= 30) throw new Error("Incomplete official stats pagination");
    seenCursors.add(token);
  }

  const ids = Object.keys(players);
  if (!ids.length) throw new Error("No player records in verified Opta season");
  const gks = ids.filter(id => players[id].goal_keeper).length;
  const out = {
    meta: {
      gradeStints: 1,
      source: "stats-api.mlssoccer.com (official Opta)",
      competition_id: COMPETITION,
      season_id: SEASON_ID,
      season: SEASON.providers.opta.year,
      site_season: SEASON.id,
      fetched_at: new Date().toISOString(),
      player_count: ids.length,
      goalkeepers: gks,
    },
    players,
    scoringStints,
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log("  ───────────────────────────────────────────────────────");
  console.log(`  ✅ ${OUT}`);
  console.log(`     ${ids.length} players (${gks} GK) · ${(JSON.stringify(out).length/1024).toFixed(0)} KB`);

  // Spot checks
  const byName = (fn, ln) => ids.map(i => players[i]).find(p => (p.player_first_name||"").includes(fn) && (p.player_last_name||"").includes(ln));
  const show = (p, label) => {
    if (!p) { console.log(`     ${label}: NOT FOUND`); return; }
    if (p.goal_keeper) {
      console.log(`     ${label}: saves=${p.goalkeeper_saves} CS=${p.clean_sheets} GA=${p.goals_conceded} xSaves=${p.adv_x_saves} mins=${p.normalized_player_minutes}`);
    } else {
      console.log(`     ${label}: xG=${(p.xG||0).toFixed(2)} chances=${p.chances} KP=${p.assists_shot_at_goal} aerialW=${p.tackling_games_air_won} clr=${p.defensive_clearances} pressures=${p.adv_player_pressure_count} mins=${p.normalized_player_minutes}`);
    }
  };
  console.log("  Spot checks:");
  show(byName("Lionel","Messi") || byName("Leo","Messi"), "Messi (MIA)");
  show(byName("Denis","Bouanga"), "Bouanga (LAFC)");
  show(byName("Brad","Stuver") || byName("B","Stuver"), "Stuver GK (ATX)");
}

main().catch(e => { console.error("  ✗ FATAL:", e.message); process.exit(1); });
