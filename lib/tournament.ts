import { prisma } from "@/lib/prisma";

export async function getTournamentData() {
  const tournament = await prisma.tournament.findUnique({
    where: { slug: "kolao-cup-2026" },
    include: {
      groups: { orderBy: { code: "asc" } },
      teams: {
        include: {
          group: true,
          logo: { select: { updatedAt: true } },
          players: {
            select: { id: true, name: true, shirtNumber: true, position: true },
            orderBy: { shirtNumber: "asc" }
          },
          _count: { select: { players: true } }
        },
        orderBy: { name: "asc" }
      },
      venues: { orderBy: { name: "asc" } },
      matches: {
        include: { homeTeam: true, awayTeam: true, group: true, venue: true },
        orderBy: [{ matchDay: "asc" }, { kickoffTime: "asc" }, { matchNumber: "asc" }]
      },
      announcements: {
        where: { published: true },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { image: { select: { announcementId: true } } }
      }
    }
  });
  if (!tournament) return null;

  const standings = tournament.groups.map((group) => {
    const rows = new Map(tournament.teams.filter((team) => team.groupId === group.id).map((team) => [team.id, {
      teamId: team.id, teamName: team.name, played: 0, won: 0, drawn: 0, lost: 0,
      goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0
    }]));
    for (const match of tournament.matches) {
      if (match.groupId !== group.id || match.status !== "COMPLETED" || match.homeScore === null || match.awayScore === null || !match.homeTeamId || !match.awayTeamId) continue;
      const home = rows.get(match.homeTeamId);
      const away = rows.get(match.awayTeamId);
      if (!home || !away) continue;
      home.played++; away.played++;
      home.goalsFor += match.homeScore; home.goalsAgainst += match.awayScore;
      away.goalsFor += match.awayScore; away.goalsAgainst += match.homeScore;
      if (match.homeScore > match.awayScore) { home.won++; home.points += 3; away.lost++; }
      else if (match.homeScore < match.awayScore) { away.won++; away.points += 3; home.lost++; }
      else { home.drawn++; away.drawn++; home.points++; away.points++; }
    }
    return {
      code: group.code,
      rows: [...rows.values()].map((row) => ({ ...row, goalDifference: row.goalsFor - row.goalsAgainst }))
        .sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.teamName.localeCompare(b.teamName))
    };
  });

  return { ...tournament, standings };
}
