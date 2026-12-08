import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { normalizeStaffCode, parseUpload, RosterInputError } from "@/lib/roster-workbook";
import { isExternalRosterTeam } from "@/lib/roster-policy";

export const runtime = "nodejs";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const validShirtDetails = (name: string, number: string) =>
  name.length > 0 && name.length <= 60 && /^\d{1,2}$/.test(number);

export async function GET(request: NextRequest) {
  const teamId = request.nextUrl.searchParams.get("teamId")?.trim();
  if (!teamId) return fail("Choose a team.");
  const players = await prisma.player.findMany({
    where: { teamId, team: { tournament: { slug: "kolao-cup-2026" } } },
    select: {
      id: true, name: true, staffCode: true, shirtNumber: true,
      externalStaffCode: true, externalName: true, externalNation: true,
      team: { select: { name: true } }
    },
    orderBy: { shirtNumber: "asc" }
  });
  const codes = players.flatMap(({ staffCode, team }) =>
    staffCode && !isExternalRosterTeam(team.name) ? [staffCode] : []
  );
  const staff = codes.length ? await prisma.staffMember.findMany({
    where: { code: { in: codes } },
    select: { code: true, name: true, company: true, department: true, nation: true }
  }) : [];
  const staffByCode = new Map(staff.map((member) => [member.code, member]));
  return NextResponse.json({
    players: players.map((player) => {
      const { id, name, shirtNumber, staffCode, externalStaffCode, externalName, externalNation, team } = player;
      if (isExternalRosterTeam(team.name)) {
        return {
          id, name, shirtNumber, staffCode: externalStaffCode,
          staff: { name: externalName, nation: externalNation, company: "IB", department: "IB" }
        };
      }
      return { id, name, shirtNumber, staffCode, staff: staffCode ? staffByCode.get(staffCode) ?? null : null };
    })
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest) {
  if (!(await isAdminSessionValid())) return fail("Admin sign-in required.", 401);
  const body = await request.json().catch(() => null);
  const teamId = typeof body?.teamId === "string" ? body.teamId.trim() : "";
  const playerId = typeof body?.playerId === "string" ? body.playerId.trim() : "";
  const name = typeof body?.shirtName === "string" ? body.shirtName.trim() : "";
  const number = typeof body?.number === "string" ? body.number.trim() : "";
  if (!teamId || !playerId) return fail("Team and player are required.");
  if (!validShirtDetails(name, number)) return fail("Enter a shirt name (1–60 characters) and number (0–99).");

  const shirtNumber = Number(number);
  try {
    const player = await prisma.$transaction(async (tx) => {
      const current = await tx.player.findFirst({
        where: { id: playerId, teamId, team: { tournament: { slug: "kolao-cup-2026" } } },
        select: { shirtNumber: true }
      });
      if (!current) return null;
      if (current.shirtNumber !== shirtNumber && await tx.player.findFirst({
        where: { teamId, shirtNumber, id: { not: playerId } },
        select: { id: true }
      })) {
        throw new RosterInputError("This shirt number already belongs to another player on this team.");
      }
      return tx.player.update({
        where: { id: playerId },
        data: { name, shirtNumber },
        select: { id: true, name: true, shirtNumber: true }
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
    return player ? NextResponse.json({ player }) : fail("Player not found on this team.", 404);
  } catch (error) {
    if (error instanceof RosterInputError) return fail(error.message, 409);
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) {
      return fail("Another change affected the roster. Please try again.", 409);
    }
    return fail("The shirt details could not be saved. Please try again.", 500);
  }
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdminSessionValid())) return fail("Admin sign-in required.", 401);
  const teamId = request.nextUrl.searchParams.get("teamId")?.trim();
  const playerId = request.nextUrl.searchParams.get("playerId")?.trim();
  if (!teamId || !playerId) return fail("Team and player are required.");

  try {
    await prisma.player.deleteMany({ where: { id: playerId, teamId } });
    return new NextResponse(null, { status: 204 });
  } catch {
    return fail("The player could not be deleted. Please try again.", 500);
  }
}

async function readRosterSubmission(request: NextRequest) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return parseUpload(request, true);
  }
  const body = await request.json().catch(() => null);
  if (!body || [body.teamId, body.staffCode, body.shirtName, body.number].some((value) => typeof value !== "string")) {
    throw new RosterInputError("Enter a Staff code, shirt name and shirt number.");
  }
  return {
    teamId: body.teamId.trim(),
    records: [{
      row: 1,
      staffCode: normalizeStaffCode(body.staffCode),
      shirtName: body.shirtName.trim(),
      number: body.number.trim(),
      staffName: typeof body.staffName === "string" ? body.staffName.trim() || null : null,
      nation: typeof body.nation === "string" ? body.nation.trim() || null : null
    }]
  };
}

export async function POST(request: NextRequest) {
  const isAdmin = await isAdminSessionValid();
  const contentType = request.headers.get("content-type")?.split(";")[0].trim();
  if (!isAdmin && contentType !== "multipart/form-data" && contentType !== "application/json") {
    return fail("Send a roster file or the details for one player.", 415);
  }
  try {
    if (!isAdmin) {
      const setting = await prisma.tournament.findUnique({
        where: { slug: "kolao-cup-2026" }, select: { publicRosterUploadEnabled: true }
      });
      if (!setting?.publicRosterUploadEnabled) return fail("Public player uploads are closed.", 403);
    }
    const { records, teamId } = await readRosterSubmission(request);
    const numbers = new Set<number>();
    for (const record of records) {
      const { row, shirtName, number } = record;
      if (!validShirtDetails(shirtName, number)) {
        throw new RosterInputError(`Row ${row}: enter a shirt name (1–60 characters) and number (0–99).`);
      }
      const shirtNumber = Number(number);
      if (numbers.has(shirtNumber)) throw new RosterInputError(`Row ${row}: duplicate shirt number.`);
      numbers.add(shirtNumber);
    }
    const count = await prisma.$transaction(async (tx) => {
      const team = await tx.team.findUnique({
        where: { id: teamId },
        select: { name: true, tournamentId: true, tournament: { select: { slug: true, publicRosterUploadEnabled: true } } }
      });
      if (!team) throw new RosterInputError("Choose an existing team.");
      if (!isAdmin && (team.tournament.slug !== "kolao-cup-2026" || !team.tournament.publicRosterUploadEnabled)) {
        return null;
      }
      if (team.tournament.slug === "kolao-cup-2026" && isExternalRosterTeam(team.name)) {
        const existing = await tx.player.findMany({
          where: { teamId, shirtNumber: { in: [...numbers] } },
          select: { id: true, shirtNumber: true }
        });
        const playersByNumber = new Map(existing.map(({ id, shirtNumber }) => [shirtNumber, id]));
        const conflict = records.find(({ number }) => playersByNumber.has(Number(number)));
        if (!isAdmin && conflict) {
          throw new RosterInputError(`Row ${conflict.row}: shirt number already belongs to a player on IB.`);
        }
        if (playersByNumber.size !== existing.length) {
          throw new RosterInputError("More than one IB player already has the same shirt number. Resolve those duplicates before importing.");
        }
        for (const { row, shirtName, number, staffCode, staffName, nation } of records) {
          if (staffCode.length > 64 || (staffName?.length ?? 0) > 120 || (nation?.length ?? 0) > 80) {
            throw new RosterInputError(`Row ${row}: use up to 64 characters for Staff code, 120 for Name and 80 for Nation.`);
          }
          const shirtNumber = Number(number);
          const id = playersByNumber.get(shirtNumber);
          const details = {
            name: shirtName,
            ...(staffCode ? { externalStaffCode: staffCode } : {}),
            ...(staffName ? { externalName: staffName } : {}),
            ...(nation ? { externalNation: nation } : {})
          };
          if (id) await tx.player.update({ where: { id }, data: details });
          else await tx.player.create({ data: { teamId, shirtNumber, ...details } });
        }
        return records.length;
      }

      const codes = new Set<string>();
      for (const { row, staffCode } of records) {
        if (!staffCode || staffCode.length > 64) throw new RosterInputError(`Row ${row}: enter a valid Staff code.`);
        if (codes.has(staffCode)) throw new RosterInputError(`Row ${row}: duplicate Staff code.`);
        codes.add(staffCode);
      }
      const staff = await tx.staffMember.findMany({ where: { code: { in: [...codes] } }, select: { code: true } });
      const validCodes = new Set(staff.map(({ code }) => code));
      if (!staff.length && !(await tx.staffMember.count())) {
        throw new RosterInputError("The staff reference data is not installed. Contact the tournament administrator.");
      }

      const otherPlayers = await tx.player.findMany({
        where: { teamId: { not: teamId }, team: { tournamentId: team.tournamentId }, staffCode: { in: [...codes] } },
        select: { staffCode: true }
      });
      const assignedCodes = new Set(otherPlayers.map((player) => player.staffCode));
      const teammates = await tx.player.findMany({
        where: { teamId, shirtNumber: { in: [...numbers] }, OR: [{ staffCode: null }, { staffCode: { notIn: [...codes] } }] },
        select: { shirtNumber: true }
      });
      const usedNumbers = new Set(teammates.map((player) => player.shirtNumber));
      const issues = records.flatMap(({ row, staffCode, number }) => {
        if (!validCodes.has(staffCode) || assignedCodes.has(staffCode)) {
          if (!isAdmin) return [`Row ${row}: this player could not be registered. Check the Staff code or contact the organizer.`];
          if (!validCodes.has(staffCode)) return [`Row ${row}: Staff code "${staffCode}" is not in the saved staff list.`];
          return [`Row ${row}: staff member already plays for another team.`];
        }
        if (usedNumbers.has(Number(number))) return [`Row ${row}: shirt number already belongs to a player on this team.`];
        return [];
      });
      if (issues.length) {
        const extra = issues.length > 5 ? ` (+${issues.length - 5} more)` : "";
        throw new RosterInputError(issues.slice(0, 5).join("\n") + extra);
      }

      const existing = await tx.player.findMany({
        where: { teamId, staffCode: { in: [...codes] } },
        select: { id: true, staffCode: true }
      });
      const playerIds = new Map(existing.map(({ id, staffCode }) => [staffCode, id]));
      if (!isAdmin && playerIds.size) {
        const row = records.find(({ staffCode }) => playerIds.has(staffCode))?.row;
        throw new RosterInputError(`Row ${row}: this player could not be registered. Check the Staff code or contact the organizer.`);
      }
      for (const { staffCode, shirtName, number } of records) {
        const player = { name: shirtName, shirtNumber: Number(number) };
        const id = playerIds.get(staffCode);
        if (id) await tx.player.update({ where: { id }, data: player });
        else await tx.player.create({ data: { ...player, teamId, staffCode } });
      }
      return records.length;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
    if (count === null) return fail("Public player uploads are closed.", 403);
    return NextResponse.json({ count });
  } catch (error) {
    if (error instanceof RosterInputError) return fail(error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) {
      return fail("Another import changed the roster. Please try again.", 409);
    }
    return fail("The import could not be saved. Please try again.", 500);
  }
}
