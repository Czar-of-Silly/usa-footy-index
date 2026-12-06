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
  const ranked = [...(single ? rows : rows.filter(matches))]
    .sort(compare)
    .map((row, i) => ({ ...row, rank: i + 1 }));
  // Preserve league rank even under a division filter or alternate statistical sort.
  if (single) return ranked.filter(matches).sort(sort || ((a, b) => a.rank - b.rank));
  return sort ? ranked.sort(sort).map((row, i) => ({ ...row, rank: i + 1 })) : ranked;
}
