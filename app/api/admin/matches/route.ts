import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { getAvailableTeams, hasRestrictedTeams, restrictedTeamMessage } from "@/lib/penalty-playoffs";
import { getTournamentData } from "@/lib/tournament";

export async function POST(request: NextRequest) {
  if (!(await isAdminSessionValid())) return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const matchDay = String(body?.matchDay ?? "");
  const kickoffTime = String(body?.kickoffTime ?? "");
  const venueId = String(body?.venueId ?? "");
  const homeTeamId = String(body?.homeTeamId ?? "");
  const awayTeamId = String(body?.awayTeamId ?? "");
  const groupCode = String(body?.groupCode ?? "");
  const stage = String(body?.stage ?? "GROUP");
  if (!/^20\d\d-\d\d-\d\d$/.test(matchDay) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(kickoffTime) || !venueId || !homeTeamId || !awayTeamId || homeTeamId === awayTeamId) {
    return NextResponse.json({ error: "Enter a valid date, time, venue, and two different teams." }, { status: 400 });
  }
  if (!["GROUP", "PENALTY_PLAYOFF", "SEMIFINAL", "FINAL"].includes(stage)) return NextResponse.json({ error: "Select a valid match stage." }, { status: 400 });
  const tournament = await prisma.tournament.findUniqueOrThrow({ where: { slug: "kolao-cup-2026" } });
  try {
    if (hasRestrictedTeams(stage)) {
      const data = await getTournamentData();
      const eligible = getAvailableTeams(stage, data);
      if (!eligible.has(homeTeamId) || !eligible.has(awayTeamId)) {
        return NextResponse.json({ error: restrictedTeamMessage(stage) }, { status: 400 });
      }
    }
    const group = groupCode ? await prisma.group.findUnique({ where: { tournamentId_code: { tournamentId: tournament.id, code: groupCode } } }) : null;
    if (groupCode && !group) return NextResponse.json({ error: "Select an existing group." }, { status: 400 });
    const match = await prisma.match.create({
      data: {
        tournamentId: tournament.id,
        seedKey: `admin-${randomUUID()}`,
        matchDay,
        kickoffTime,
        stage: stage as "GROUP" | "PENALTY_PLAYOFF" | "SEMIFINAL" | "FINAL",
        status: "SCHEDULED",
        venueId,
        homeTeamId,
        awayTeamId,
        groupId: stage === "GROUP" ? group?.id ?? null : null
      }
    });
    return NextResponse.json({ ok: true, match }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not create match. Confirm that the selected teams and venue exist." }, { status: 400 });
  }
}
