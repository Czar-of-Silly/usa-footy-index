import standings from "../analytics/standings.js";

// A division is a view of the league table, not a new table or a playoff seed.
export function standingsView(config) {
  const single = config?.table === "single-table";
  const groups = single ? Object.keys(config.divisions || {}) : ["Eastern", "Western"];
  return {
    single,
    label: single ? "Division" : "Conference",
    options: [["All", single ? "All clubs" : "All"], ...groups],
  };
}

export function tableRows(rows, { config, group = "All", groupOf, compare, sort }) {
  const { single, options } = standingsView(config);
  const selection = options.some(o => (Array.isArray(o) ? o[0] : o) === group) ? group : "All";
  const matches = row => selection === "All" || groupOf(row) === selection;
  const ranked = standings.rankMlsStandings(single ? rows : rows.filter(matches),config,compare);
  const visible = single ? ranked.filter(matches) : ranked;
  // Alternate sorts change the view, not the club’s points-table rank.
  return sort ? visible.sort(sort) : visible;
}
