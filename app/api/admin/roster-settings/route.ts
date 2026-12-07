import { NextRequest, NextResponse } from "next/server";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function PUT(request: NextRequest) {
  if (!(await isAdminSessionValid())) {
    return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return NextResponse.json({ error: "Expected a JSON request." }, { status: 415 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.publicRosterUploadEnabled !== "boolean") {
    return NextResponse.json({ error: "Choose whether public player uploads are open." }, { status: 400 });
  }
  try {
    const setting = await prisma.tournament.update({
      where: { slug: "kolao-cup-2026" },
      data: { publicRosterUploadEnabled: body.publicRosterUploadEnabled },
      select: { publicRosterUploadEnabled: true }
    });
    return NextResponse.json(setting);
  } catch {
    return NextResponse.json({ error: "Could not save the upload setting." }, { status: 500 });
  }
}
