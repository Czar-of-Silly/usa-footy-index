// These facts are shared by the HTML preview and the SPA document title.
export function playerClubLabel(name, status) {
  if (!name) return null;
  if (status === "departed") return "last club: " + name;
  return status === "current" ? name : "last recorded club: " + name;
}
