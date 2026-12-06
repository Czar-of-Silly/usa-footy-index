# MLS season rollover

The Index distinguishes an MLS season from a calendar year. Its active season is
an explicit choice in `src/season/catalog.js`, shared by the site and its data
refresh. The 2026 records remain usable after January 1. Automatic updates stop
when the configured live window ends, rather than moving new rosters into the
completed season or changing years independently in each provider.

| Season key | Format | Status |
| --- | --- | --- |
| `2026` | Conference standings, 34 matches per club | Published |
| `2027-sprint` | Conference-only 14-match regular season | 210 announced fixtures verified; player stats pending |
| `2027-28` | 34 matches per club, a single league table and five divisions | Format and alignments verified; provider scopes pending |
| `2028-29` | Next standard summer-to-spring season | Provider scopes, dates and club alignment pending |

The new divisions start with [2027–28](https://www.mlssoccer.com/news/mls-announces-new-competition-format-for-the-2027-28-mls-season),
not the [Sprint](https://www.mlssoccer.com/news/major-league-soccer-announces-2027-sprint-season-schedule).
The overall league table and Division Series standings are distinct: the latter
use only the 10 games each club plays within its division. Filtering the overall
table by division does not calculate Division Series standings or playoff seeds.

## Activation checklist

1. Verify live, nonempty player data against the season's official provider ID,
   ESPN match/standings selectors, and ASA season selector. A preseason ESPN
   response with zero played is not permission to activate player ratings. As
   of the schedule check, the Opta directory lists Sprint as `MLS-SEA-0002KB`
   but the corresponding player-statistics response does not yet supply rows.
2. Confirm the first and last regular-season dates, the provider's competition
   stage, and that fixtures cannot fall into two season keys. For a season
   crossing New Year, verify both halves. Test mixed, empty, and failed inputs.
3. Run an isolated refresh and compare actual fixtures, standings, player
   records, grade coverage, and generation output. Keep the old season's
   tagged cache. Hold the current key until the new cache passes validation.
4. Deliberately update the published catalog and active key together with the
   verified cache, then run a production refresh. Confirm the new season is
   selectable, prior season routes remain intact, and ranking history/news
   show only the active season.

Revalidate the Sprint fixture-only preview with
`node scripts/fetch-sprint-schedule.js`. The export contains only dates and club
identities, not a preseason or synthetic standings table.
