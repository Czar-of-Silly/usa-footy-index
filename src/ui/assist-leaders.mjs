// Season totals are independent of eligibility for a grade. Ignore unavailable
// assists, and do not break a tie using minutes, input order, or player grade.
export function assistLeaders(players) {
  let value = null;
  let leaders = [];
  for (const player of players) {
    const count = player?.assists;
    if (!player?.name || !Number.isSafeInteger(count) || count < 0) continue;
    if (value === null || count > value) {
      value = count;
      leaders = [player];
    } else if (count === value) leaders.push(player);
  }
  return { value, leaders: value > 0 ? leaders.sort((a, b) => a.name.localeCompare(b.name, "en")) : [] };
}

export function assistWire({ value, leaders }) {
  if (!leaders.length) return null;
  const names = leaders.map(p => p.name.toUpperCase()).join(" / ");
  return leaders.length === 1 ? `PRIMARY ASSISTS: ${names} ${value}` : `PRIMARY ASSISTS: ${leaders.length}-WAY TIE AT ${value} · ${names}`;
}
