const count = n => Number.isInteger(n) && n >= 0 ? n : null;

export function clubSeasonRecord(abbr, season, standings, record, playersById) {
  const totalGoals = count(standings.find(row => row.team === abbr)?.gf);
  const rows = record?.season === season ? record.clubs?.[abbr] : null;
  if (!Array.isArray(rows) || !rows.length)
    return { totalGoals, totalAssists:null, leaders:[], former:[], byId:new Map() };
  const byId = new Map(rows.map(row => [row.id, row]));
  const people = rows.map(row => {
    const player = playersById.get(row.id);
    return { ...row, player, name:player?.name || row.name || "Unnamed player",
      former: !player || player.team !== abbr || player.departed || player.rosterConfirmed === false };
  });
  const allGoals = rows.every(row => count(row.g) !== null);
  const attributedGoals = rows.reduce((sum, row) => sum + (row.g ?? 0), 0);
  const max = Math.max(0, ...rows.map(row => row.g ?? 0));
  const leaders = allGoals && (totalGoals === null || attributedGoals <= totalGoals) && max > 0
    ? people.filter(row => row.g === max).sort((a,b)=>a.name.localeCompare(b.name)) : [];
  const totalAssists = rows.every(row => count(row.a) !== null) && (totalGoals === null || attributedGoals <= totalGoals)
    ? rows.reduce((sum, row) => sum + row.a, 0) : null;
  const former = people.filter(row => row.former).sort((a,b)=>(b.g??-1)-(a.g??-1) || (b.a??-1)-(a.a??-1) || a.name.localeCompare(b.name));
  return { totalGoals, totalAssists, leaders, former, byId };
}
