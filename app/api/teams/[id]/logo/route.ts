import { NextRequest, NextResponse } from "next/server";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { readTeamLogo, TeamLogoError } from "@/lib/team-logo";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const { id } = await params;
  const logo = await prisma.teamLogo.findUnique({ where: { teamId: id } });
  if (!logo) return new NextResponse(null, { status: 404 });
  return new NextResponse(Uint8Array.from(logo.image).buffer, {
    headers: {
      "Content-Type": logo.contentType,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'"
    }
  });
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  if (!(await isAdminSessionValid())) {
    return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  }
  if (Number(request.headers.get("content-length")) > 1024 * 1024 + 65536) {
    return NextResponse.json({ error: "Team logos must be 1 MB or smaller." }, { status: 413 });
  }
  const { id } = await params;
  try {
    const form = await request.formData().catch(() => null);
    const logo = await readTeamLogo(form?.get("logo") ?? null);
    if (!logo) return NextResponse.json({ error: "Choose a logo to upload." }, { status: 400 });
    const team = await prisma.team.findUnique({ where: { id }, select: { id: true } });
    if (!team) return NextResponse.json({ error: "Team not found." }, { status: 404 });

    await prisma.teamLogo.upsert({
      where: { teamId: id },
      update: logo,
      create: { teamId: id, ...logo }
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof TeamLogoError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: "Could not save the logo. Please try again." }, { status: 500 });
  }
}
