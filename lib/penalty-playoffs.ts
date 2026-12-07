type Standings = { code: string; rows: { teamId: string }[] }[];
type PlayoffMatch = {
  id: string;
  stage: string;
  status: string;
  homeTeam: { id: string; name: string } | null;
  awayTeam: { id: string; name: string } | null;
  homePenalties: number | null;
  awayPenalties: number | null;
};

export function hasRestrictedTeams(stage: string) {
  return stage === "PENALTY_PLAYOFF" || stage === "SEMIFINAL";
}

function getGroupTeams(standings: Standings, rank: number) {
  return new Map<string, string>(standings.flatMap(({ code, rows }) =>
    rows[rank - 1] ? [[rows[rank - 1].teamId, `Group ${code} #${rank}`] as const] : []
  ));
}

export function getPenaltyPlayoffStandings(matches: PlayoffMatch[]) {
  const fixtures = matches.filter(({ stage, status }) =>
    stage === "PENALTY_PLAYOFF" && status !== "CANCELLED"
  );
  const teams = new Map<string, { teamId: string; name: string; played: number; scored: number }>();
  let completed = 0;
  for (const { status, homeTeam, awayTeam, homePenalties, awayPenalties } of fixtures) {
    for (const team of [homeTeam, awayTeam]) {
      if (team && !teams.has(team.id)) {
        teams.set(team.id, { teamId: team.id, name: team.name, played: 0, scored: 0 });
      }
    }
    if (status !== "COMPLETED" || !homeTeam || !awayTeam || homeTeam.id === awayTeam.id ||
        homePenalties === null || awayPenalties === null) continue;
    const home = teams.get(homeTeam.id)!;
    const away = teams.get(awayTeam.id)!;
    home.played++;
    home.scored += homePenalties;
    away.played++;
    away.scored += awayPenalties;
    completed++;
  }
  const sorted = [...teams.values()].sort((a, b) => b.scored - a.scored || a.name.localeCompare(b.name));
  const rows = sorted.map((team) => ({
    ...team,
    rank: completed > 0 ? sorted.findIndex(({ scored }) => scored === team.scored) + 1 : null
  }));
  const [leader, next] = rows;
  const finished = completed > 0 && completed === fixtures.length;
  const winner = finished && leader && leader.scored !== next?.scored ? leader.teamId : null;
  return { rows, winner, finished };
}

export function getEligibleTeams(stage: string, data: { standings: Standings; matches: PlayoffMatch[] } | null) {
  if (stage === "PENALTY_PLAYOFF") return getGroupTeams(data?.standings ?? [], 2);
  if (stage !== "SEMIFINAL") return new Map<string, string>();
  const teams = getGroupTeams(data?.standings ?? [], 1);
  const { winner } = getPenaltyPlayoffStandings(data?.matches ?? []);
  if (winner && !teams.has(winner)) teams.set(winner, "Penalty play-off winner");
  return teams;
}

export function restrictedTeamMessage(stage: string) {
  if (stage === "SEMIFINAL") return "Choose a group winner or the penalty play-off winner.";
  return "Choose the second-place teams from the group standings.";
}

export function getAvailableTeams(
  stage: string,
  data: { standings: Standings; matches: PlayoffMatch[] } | null,
  matchId?: string
) {
  const eligible = getEligibleTeams(stage, data);
  if (stage === "SEMIFINAL") {
    for (const { id, stage, status, homeTeam, awayTeam } of data?.matches ?? []) {
      if (id === matchId || stage !== "SEMIFINAL" || status === "CANCELLED") continue;
      if (homeTeam) eligible.delete(homeTeam.id);
      if (awayTeam) eligible.delete(awayTeam.id);
    }
  }
  return eligible;
}
