import { Prisma } from "@prisma/client";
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
  const isAdmin = await isAdminSessionValid();
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    return NextResponse.json({ error: "Choose a logo file." }, { status: 415 });
  }
  if (Number(request.headers.get("content-length")) > 1024 * 1024 + 65536) {
    return NextResponse.json({ error: "Team logos must be 1 MB or smaller." }, { status: 413 });
  }
  const { id } = await params;
  try {
    const form = await request.formData().catch(() => null);
    const logo = await readTeamLogo(form?.get("logo") ?? null);
    if (!logo) return NextResponse.json({ error: "Choose a logo to upload." }, { status: 400 });

    const outcome = await prisma.$transaction(async (tx) => {
      const team = await tx.team.findUnique({
        where: { id },
        select: {
          tournament: { select: { publicRosterUploadEnabled: true } },
          logo: { select: { teamId: true } }
        }
      });
      if (!team) return "missing";
      if (!isAdmin) {
        if (!team.tournament.publicRosterUploadEnabled) return "closed";
        if (team.logo) return "exists";
        await tx.teamLogo.create({ data: { teamId: id, ...logo } });
      } else {
        await tx.teamLogo.upsert({
          where: { teamId: id }, update: logo, create: { teamId: id, ...logo }
        });
      }
      return "saved";
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (outcome === "missing") return NextResponse.json({ error: "Team not found." }, { status: 404 });
    if (outcome === "closed") return NextResponse.json({ error: "Public uploads are closed." }, { status: 403 });
    if (outcome === "exists") return NextResponse.json({ error: "This team already has a logo. Ask an admin to replace it." }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof TeamLogoError) return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) {
      return NextResponse.json({ error: "The team logo changed while you were uploading. Refresh and try again." }, { status: 409 });
    }
    return NextResponse.json({ error: "Could not save the logo. Please try again." }, { status: 500 });
  }
}
