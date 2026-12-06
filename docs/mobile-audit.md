# Mobile audit, December 2026

Tested a captured production build and the fix against the same public data in isolated browser contexts. Chromium and WebKit were exercised at phone dimensions, with a WebKit landscape spot check. This is engine/viewport coverage, not a physical-device test.

## Regression cases

- At 320 CSS px, Home (with and without My Club), Leaders, the three-player Compare view, and season loading must fit the viewport, with the fixed bottom navigation reachable. Check the full-size layout at 390/440 px and rotate to short landscape.
- Follow a club, reload, and verify the five league-form results remain distinct from its playoff score. Open More, select Playoffs, filter by club, inspect the Sprint format preview, and switch to the 2025 archive. The archive must not show current fixtures.
- Open mobile search: test an empty-result query, then look up Płacheta without accents. Use Tab/Shift+Tab and Escape; focus must stay in the active overlay and return to the opener. Check the profile, including Messi's full match log: only the log's table should scroll horizontally.
- Confirm Home, Players, Teams, Rankings, Playoffs, Matchups, Leaders and its alternate views, Values, Positions, Compare, Trade Machine, Ask, season ratings, Defense, Passing and Methodology still render. Select both clubs and players in Trade Machine and open a three-player Compare permalink.
- Scroll to the bottom on a phone: footer text must remain above the fixed navigation. A nonexistent URL must keep its address and show the not-found page, not redirect to Home.
- Ask's mobile layout was inspected without calling the live API. The release leaves the data, grades, editorial logic and newsletter unchanged.
