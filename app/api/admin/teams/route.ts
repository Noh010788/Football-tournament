import { NextRequest, NextResponse } from "next/server";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { readTeamLogo, TeamLogoError } from "@/lib/team-logo";

export async function POST(request: NextRequest) {
  if (!(await isAdminSessionValid())) return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  const isForm = request.headers.get("content-type")?.startsWith("multipart/form-data");
  if (isForm && Number(request.headers.get("content-length")) > 1024 * 1024 + 65536) {
    return NextResponse.json({ error: "Team logos must be 1 MB or smaller." }, { status: 413 });
  }
  const form = isForm ? await request.formData().catch(() => null) : null;
  const body = isForm ? (form && Object.fromEntries(form)) : await request.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  const department = String(body?.department ?? "").trim();
  const groupCode = String(body?.groupCode ?? "").trim().toUpperCase();
  if (!name || name.length > 80) return NextResponse.json({ error: "Enter a team name (up to 80 characters)." }, { status: 400 });

  try {
    const logo = await readTeamLogo(form?.get("logo") ?? null);
    const tournament = await prisma.tournament.findUniqueOrThrow({ where: { slug: "kolao-cup-2026" } });
    const group = groupCode ? await prisma.group.findUnique({ where: { tournamentId_code: { tournamentId: tournament.id, code: groupCode } } }) : null;
    if (groupCode && !group) return NextResponse.json({ error: "Select an existing group." }, { status: 400 });
    const team = await prisma.team.create({
      data: {
        tournamentId: tournament.id,
        name,
        department: department || null,
        groupId: group?.id,
        ...(logo ? { logo: { create: logo } } : {})
      }
    });
    return NextResponse.json({ ok: true, team }, { status: 201 });
  } catch (error) {
    if (error instanceof TeamLogoError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: "Could not create team. Check if the name already exists." }, { status: 400 });
  }
}
