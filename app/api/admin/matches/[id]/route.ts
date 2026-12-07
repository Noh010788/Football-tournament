import { NextRequest, NextResponse } from "next/server";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { readGoalEntries, type GoalScorer } from "@/lib/match-goals";
import { getAvailableTeams, hasRestrictedTeams, restrictedTeamMessage } from "@/lib/penalty-playoffs";
import { getTournamentData } from "@/lib/tournament";

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminSessionValid())) return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const { homeScore, awayScore, homePenalties, awayPenalties, status, matchDay, kickoffTime, endTime, venueId, homeTeamId, awayTeamId } = body ?? {};
  const parseScore = (value: unknown) => value === "" || value === null ? null : value === undefined ? undefined : Number(value);
  const scores = [homeScore, awayScore, homePenalties, awayPenalties].map(parseScore);
  if (scores.some((value) => value !== undefined && value !== null && (!Number.isInteger(value) || value < 0 || value > 99))) {
    return NextResponse.json({ error: "Scores must be whole numbers from 0 to 99." }, { status: 400 });
  }
  if (status !== undefined && !["SCHEDULED", "LIVE", "COMPLETED", "CANCELLED"].includes(status)) {
    return NextResponse.json({ error: "Invalid match status." }, { status: 400 });
  }
  const isTime = (value: unknown): value is string =>
    typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (matchDay !== undefined) {
    const timestamp = typeof matchDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(matchDay)
      ? new Date(`${matchDay}T00:00:00Z`)
      : null;
    if (!timestamp || !Number.isFinite(timestamp.getTime()) || timestamp.toISOString().slice(0, 10) !== matchDay) {
      return NextResponse.json({ error: "Choose a valid match date." }, { status: 400 });
    }
  }
  if (kickoffTime !== undefined && !isTime(kickoffTime)) {
    return NextResponse.json({ error: "Kickoff time must use HH:MM format." }, { status: 400 });
  }
  if (endTime !== undefined && endTime !== null && endTime !== "" && !isTime(endTime)) {
    return NextResponse.json({ error: "End time must use HH:MM format or be left blank." }, { status: 400 });
  }

  try {
    const current = await prisma.match.findUnique({ where: { id } });
    if (!current) return NextResponse.json({ error: "Match not found." }, { status: 404 });
    if (kickoffTime !== undefined || endTime !== undefined) {
      const start = kickoffTime ?? current.kickoffTime;
      const finish = endTime === undefined ? current.endTime : endTime;
      if (finish && finish <= start) {
        return NextResponse.json({ error: "End time must be after kick-off. Clear it if the end time is unknown." }, { status: 400 });
      }
    }

    const submitted = body?.goalScorers;
    let rawGoals = submitted === undefined ? current.goalScorers ?? [] : submitted;
    if (typeof rawGoals === "string") {
      try { rawGoals = JSON.parse(rawGoals); }
      catch { return NextResponse.json({ error: "Invalid goal scorers." }, { status: 400 }); }
    }
    const goals = readGoalEntries(rawGoals);
    if (!goals) {
      return NextResponse.json({ error: "Choose each scorer once and enter 1 to 99 goals." }, { status: 400 });
    }

    const teamIds = {
      home: homeTeamId === undefined ? current.homeTeamId : homeTeamId || null,
      away: awayTeamId === undefined ? current.awayTeamId : awayTeamId || null
    };
    const previousTeamIds = { home: current.homeTeamId, away: current.awayTeamId };
    if (hasRestrictedTeams(current.stage) &&
        (teamIds.home !== previousTeamIds.home || teamIds.away !== previousTeamIds.away)) {
      if (teamIds.home && teamIds.home === teamIds.away) {
        return NextResponse.json({ error: "Choose two different teams for this match." }, { status: 400 });
      }
      const data = await getTournamentData();
      const eligible = getAvailableTeams(current.stage, data?.id === current.tournamentId ? data : null, id);
      if ((["home", "away"] as const).some((side) =>
        teamIds[side] && teamIds[side] !== previousTeamIds[side] && !eligible.has(teamIds[side])
      )) {
        return NextResponse.json({ error: restrictedTeamMessage(current.stage) }, { status: 400 });
      }
    }
    const currentGoals = Array.isArray(current.goalScorers) ? current.goalScorers : [];
    const totals = { home: 0, away: 0 };
    const players = goals.length > 0 ? await prisma.player.findMany({
      where: { id: { in: goals.map(({ playerId }) => playerId) } },
      select: { id: true, name: true, teamId: true }
    }) : [];
    const playersById = new Map(players.map((player) => [player.id, player]));
    const goalScorers: GoalScorer[] = [];
    for (const goal of goals) {
      const player = playersById.get(goal.playerId);
      const previous = currentGoals.find((item) =>
        item && typeof item === "object" && !Array.isArray(item) &&
        item.side === goal.side && item.playerId === goal.playerId &&
        typeof item.name === "string"
      );
      const legacyName = previous && typeof previous === "object" && !Array.isArray(previous)
        && typeof previous.name === "string" ? previous.name : null;
      const teamId = teamIds[goal.side];
      const name = player && player.teamId === teamId ? player.name
        : teamId && teamId === previousTeamIds[goal.side] ? legacyName : null;
      if (!name) {
        return NextResponse.json({ error: "Each scorer must belong to the selected team." }, { status: 400 });
      }
      goalScorers.push({ ...goal, name });
      totals[goal.side] += goal.goals;
    }
    const nextHomeScore = homeScore === undefined ? current.homeScore : parseScore(homeScore);
    const nextAwayScore = awayScore === undefined ? current.awayScore : parseScore(awayScore);
    if ((nextHomeScore != null && totals.home > nextHomeScore) || (nextAwayScore != null && totals.away > nextAwayScore)) {
      return NextResponse.json({ error: "Goals credited to players cannot exceed their team's score." }, { status: 400 });
    }

    const match = await prisma.match.update({
      where: { id },
      data: {
        ...(homeScore !== undefined ? { homeScore: parseScore(homeScore) } : {}),
        ...(awayScore !== undefined ? { awayScore: parseScore(awayScore) } : {}),
        ...(homePenalties !== undefined ? { homePenalties: parseScore(homePenalties) } : {}),
        ...(awayPenalties !== undefined ? { awayPenalties: parseScore(awayPenalties) } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(matchDay !== undefined ? { matchDay } : {}),
        ...(kickoffTime !== undefined ? { kickoffTime } : {}),
        ...(endTime !== undefined ? { endTime: endTime || null } : {}),
        ...(submitted !== undefined ? { goalScorers } : {}),
        ...(venueId !== undefined ? { venueId: venueId || null } : {}),
        ...(homeTeamId !== undefined ? { homeTeamId: homeTeamId || null } : {}),
        ...(awayTeamId !== undefined ? { awayTeamId: awayTeamId || null } : {})
      }
    });
    return NextResponse.json({ ok: true, match });
  } catch {
    return NextResponse.json({ error: "Could not update this match." }, { status: 404 });
  }
}
