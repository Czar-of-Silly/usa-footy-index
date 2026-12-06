// Apply dated MLSPA salaries using unique, same-club verified names.
// Official MLS roster flags are already joined by fetch-data; never change DP
// status from salary amounts or a guessed match against a separate DP list.
const fs = require("node:fs");
const path = require("node:path");
const { applySalaryGuide } = require("./src/data/salary-identity.js");

function main() {
  const dir = path.join(process.cwd(), "public", "data");
  const cachePath = path.join(dir, "mls-cache.json");
  const load = (filename) => JSON.parse(fs.readFileSync(filename, "utf8"));
  const cache = load(cachePath);
  const salary = load(path.join(dir, "salary-cache.json"));
  const roster = load(path.join(dir, "rosters-cache.json"));
  const result = applySalaryGuide(cache,salary,roster);
  if (!result.asOf) console.warn("No verified guide date for this season; salary fields withheld.");
  console.log(`MLSPA salary guide ${result.asOf ?? "unavailable"}: ${result.matched}/${cache.players.length} matched; ${result.ambiguous} ambiguous.`);
  // The normal refresh workflow copies this verified snapshot to the season-
  // tagged mirror after this step. A failed write must not truncate the cache.
  const pending = cachePath + ".salary-next";
  fs.writeFileSync(pending, JSON.stringify(cache));
  fs.renameSync(pending, cachePath);
}

if (require.main === module) main();
