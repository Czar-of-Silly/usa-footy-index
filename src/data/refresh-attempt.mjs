// The attempted GitHub workflow and the last published sporting record are
// deliberately independent. Success here is not a claim that new data shipped.
import { dateInSeason } from "./feed-season.js";
export const REFRESH_RUNS_PAGE = "https://github.com/Czar-of-Silly/usa-footy-index/actions/workflows/update-data.yml";
const statuses = {
  queued:"Queued", running:"In progress", passed:"Workflow passed",
  failed:"Failed", cancelled:"Cancelled", skipped:"Skipped", blocked:"Needs attention",
};
const trackedEvents = new Set(["schedule","workflow_dispatch"]);
const isoTime = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) ? value : null;
const validId = id => Number.isSafeInteger(id) && id > 0;

function attemptState(status, conclusion) {
  if (["queued","requested","pending","waiting"].includes(status)) return "queued";
  if (status === "in_progress") return "running";
  if (status !== "completed") return null;
  if (conclusion === "success") return "passed";
  if (["failure","timed_out","startup_failure"].includes(conclusion)) return "failed";
  if (conclusion === "cancelled") return "cancelled";
  if (["skipped","neutral"].includes(conclusion)) return "skipped";
  if (["action_required","stale"].includes(conclusion)) return "blocked";
  return null;
}

export function latestRefreshAttempt(payload, season) {
  if (!season?.start || !season?.end || !Array.isArray(payload?.workflow_runs)) return {available:false,attempt:null};
  const runs = payload.workflow_runs.filter(run =>
    validId(run?.id) && run.head_branch === "main" && trackedEvents.has(run.event) &&
    run.path === ".github/workflows/update-data.yml"
  ).map(run=>({run,at:isoTime(run.run_started_at) ?? isoTime(run.created_at)}));
  // A malformed record from the intended workflow cannot prove it passed.
  if (runs.some(r=>!r.at)) return {available:false,attempt:null};
  const latest = runs.filter(r=>dateInSeason(r.at,season))
    .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||b.run.id-a.run.id)[0];
  if (!latest) return {available:true,attempt:null};
  const state = attemptState(latest.run.status,latest.run.conclusion);
  return state ? {available:true,attempt:{id:latest.run.id,at:latest.at,state}}
    : {available:false,attempt:null};
}

export function verifiedAttemptResponse(response) {
  if (response?.available !== true) return {available:false,attempt:null};
  const a = response.attempt;
  if (a === null) return {available:true,attempt:null};
  if (!validId(a?.id) || !isoTime(a.at) || !Object.hasOwn(statuses,a.state))
    return {available:false,attempt:null};
  return {available:true,attempt:{id:a.id,at:a.at,state:a.state}};
}

export function attemptLabel(attempt) {
  return attempt && Object.hasOwn(statuses,attempt.state) ? statuses[attempt.state] : null;
}
export function runPage(attempt) {
  return validId(attempt?.id) ? "https://github.com/Czar-of-Silly/usa-footy-index/actions/runs/"+attempt.id : REFRESH_RUNS_PAGE;
}
export function latestAttemptWarning(attempt, publishedAt) {
  if (!["failed","cancelled","blocked"].includes(attempt?.state) ||
      !isoTime(attempt?.at) || !Number.isFinite(Date.parse(publishedAt)) || Date.parse(attempt.at) <= Date.parse(publishedAt)) return null;
  const status = {failed:"failed",cancelled:"was cancelled",blocked:"needs attention"}[attempt.state];
  return "The latest refresh attempt "+status+". The last verified data is still displayed.";
}
