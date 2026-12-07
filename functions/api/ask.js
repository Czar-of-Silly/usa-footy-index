// functions/api/ask.js
// Cloudflare Pages Function — Ask USFI chatbot endpoint
// Endpoint: POST /api/ask with JSON { question: "who is the best defender?" }
// Returns:  { answer: "..." }
//
// The ANTHROPIC_API_KEY is set as a Cloudflare Pages environment variable
// (dashboard -> the Pages project -> Settings -> Environment variables).
// It is never exposed to browsers.
//
// Context strategy: always include standings + leaders (small), and full stat
// rows only for players whose names appear in the question — so a typical
// call costs a fraction of a cent on Haiku.

import { mentionedTeams, playoffFinals, regularSeasonMatchContext,
  requestedMatchDates, upcomingPlayoffFixtures } from "../../src/data/ask-record.mjs";
import { seasonConfig } from "../../src/season/catalog.js";

const MODEL = "claude-haiku-4-5";
const MAX_QUESTION = 300;
const MAX_ANSWER_TOKENS = 450;

export async function onRequestPost(context) {
  const { request, env } = context;
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  };
  const json = (obj, status = 200) =>
    new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    if (!env.ANTHROPIC_API_KEY) return json({ error: "Ask USFI isn't configured yet." }, 500);

    const body = await request.json().catch(() => ({}));
    const question = String(body.question || "").trim().slice(0, MAX_QUESTION);
    if (question.length < 3) return json({ error: "Ask a real question." }, 400);

    // question log for product insight — no-op unless the ASK_LOGS KV
    // binding is configured in the Pages dashboard. Never blocks the answer.
    try {
      if (env.ASK_LOGS) {
        const logKey = "q:" + Date.now().toString().padStart(14, "0") + ":" + Math.random().toString(36).slice(2, 8);
        context.waitUntil(env.ASK_LOGS.put(logKey, JSON.stringify({ q: question, t: new Date().toISOString() }), { expirationTtl: 60 * 60 * 24 * 90 }));
      }
    } catch (e) { /* logging must never break the bot */ }

    // very light per-IP throttle via Cloudflare cache (best-effort, not a wall)
    const ip = request.headers.get("CF-Connecting-IP") || "anon";
    const throttleKey = new Request("https://throttle.usfi/" + ip + "/" + Math.floor(Date.now() / 60000));
    const cacheHit = await caches.default.match(throttleKey);
    const count = cacheHit ? parseInt(await cacheHit.text(), 10) : 0;
    if (count >= 12) return json({ error: "Easy on the desk — try again in a minute." }, 429);
    await caches.default.put(throttleKey, new Response(String(count + 1), { headers: { "Cache-Control": "max-age=60" } }));

    // load the compact context the data pipeline builds
    const ctxRes = await env.ASSETS.fetch(new URL("/data/ask-context.json", request.url));
    if (!ctxRes.ok) return json({ error: "The record is being rebuilt — try again shortly." }, 503);
    const ctx = await ctxRes.json();

    // question-aware packing: leaders + standings always; full rows for named players
    const qTokens = question.toLowerCase().match(/[a-zà-þ'’-]{4,}/g) || [];
    const matched = [];
    for (const row of ctx.players || []) {
      const name = String(row[0]).toLowerCase();
      if (qTokens.some(t => name.includes(t))) { matched.push(row); if (matched.length >= 12) break; }
    }
    // team-aware packing: if the question names a team, include its roster rows
    const teamHits = mentionedTeams(question, ctx.standings || []);
    // Load independently verified, same-season assets. A playoff-only refresh
    // should not require rebuilding the stats/grade context.
    const active = seasonConfig(ctx.season);
    const readMatchAsset = async (label) => {
      try {
        const response = await env.ASSETS.fetch(new URL(`/data/${label}-${active.id}.json`,request.url));
        return response.ok ? await response.json() : null;
      } catch { return null; }
    };
    const [regular, playoffs] = await Promise.all([
      active?.providers ? readMatchAsset("regular-season-results") : null,
      active?.id === 2026 ? readMatchAsset("playoffs") : null,
    ]);
    const now = Date.now(), dates = requestedMatchDates(question,now);
    const matchOptions = { teams:teamHits, dates, clubs:new Set((ctx.standings||[]).map(s=>s.team)) };
    const regularSeason = regularSeasonMatchContext(regular,ctx.season,ctx.standings,{...matchOptions,now});
    const recentPlayoffResults = playoffFinals(playoffs,ctx.season,now,matchOptions);
    const upcomingPlayoffs = upcomingPlayoffFixtures(playoffs,ctx.season,now,matchOptions);
    const teamRows = {};
    for (const row of ctx.players || []) {
      if (!teamHits.includes(row[1]) || (ctx.rosterNamesByClub?.[row[1]] && !ctx.rosterNamesByClub[row[1]].includes(row[0]))) continue;
      (teamRows[row[1]] = teamRows[row[1]] || []).push(row);
    }
    for (const t of Object.keys(teamRows)) {
      teamRows[t] = teamRows[t].sort((a, b) => (b[7] || 0) - (a[7] || 0)).slice(0, 30);
    }

    const namedPlayers = new Set(matched.map(row=>row[0]));
    const clubScoring = {};
    for(const [club,record] of Object.entries(ctx.clubScoring||{})){
      const namesHere=(record.stints||[]).filter(row=>namedPlayers.has(row[0]));
      if(teamHits.includes(club)||namesHere.length)
        clubScoring[club]={goals:record.goals,primaryAssists:record.primaryAssists,topScorers:record.topScorers,
          playerStints:teamHits.includes(club)?record.stints:namesHere};
    }

    const packed = {
      note: ctx.note, season: ctx.season, dataAsOf: ctx.dataAsOf ?? ctx.generated,
      standings: ctx.standings,
      ...regularSeason,
      recentPlayoffResults, upcomingPlayoffFixtures:upcomingPlayoffs,
      transfers: ctx.transfers || { arrivals: [], departures: [] },
      newsroom: ctx.newsroom || [],
      topRatedByPosition: ctx.topRatedByPosition,
      topScorers: ctx.topScorers, topAssists: ctx.topAssists, topTacklers: ctx.topTacklers,
      playersMentionedInQuestion: matched,
      teamsMentionedInQuestion: teamRows,
      clubScoring
    };

    const prompt = `You are the desk assistant for USA Footy Index, an MLS analytics broadsheet. Answer the reader's question using ONLY the data record below. Voice: plain, confident newspaper desk. Two to five sentences, no lists, no em dashes, no exclamation marks, no emoji.

If the record doesn't contain what's needed, say so plainly and suggest what the Index does track. Never invent stats, transfers, injuries, or players. Grades are on the Index's 0-99 scale. Standings, player season stats, regularSeasonHeadToHead and recentRegularSeasonResults are regular season only. Match lists are bounded selections, not the complete schedule; never infer teams did not play because a list is empty. Use the exact pair, date, and competition asked for; if ambiguous, separate regular-season and playoff meetings and give their dates. The scheduled upcomingPlayoffFixtures list is separate from recentPlayoffResults; date and kickoffET use Eastern time. Never report a scheduled fixture as played or invent a kickoff. For playoff finals, when a shootout is recorded, give the match score and shootout winner (not a tie). When giving season assist figures or leaders, explicitly call these primary assists. The data excludes secondary assists; do not present these as MLS headline totals. Player rows describe a player’s full MLS season, not their output for the listed club. For goals and primary assists at a specific club, use clubScoring and its playerStints [name, club goals, club primary assists, club appearances]. Club stints include former players, so they are not roster membership. Do not add full-season player rows to produce club totals.

DATA RECORD:
${JSON.stringify(packed)}

READER'S QUESTION: ${question}`;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: MAX_ANSWER_TOKENS, messages: [{ role: "user", content: prompt }] })
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 120);
      return json({ error: "The desk is briefly unavailable.", detail }, 502);
    }
    const data = await res.json();
    let answer = (data.content || []).map(c => c.text || "").join("").trim();
    answer = answer.replace(/\s*[—–]\s*/g, ", ").replace(/,\s*,/g, ", ");
    if (!answer) return json({ error: "No answer came back — try rephrasing." }, 502);

    return json({ answer });
  } catch (e) {
    return json({ error: "Something went sideways at the desk." }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}
