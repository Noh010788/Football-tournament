import { NextRequest, NextResponse } from "next/server";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  if (!(await isAdminSessionValid())) return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const title = String(body?.title ?? "").trim();
  const content = String(body?.content ?? "").trim();
  if (!title || !content || title.length > 120 || content.length > 1000) {
    return NextResponse.json({ error: "Enter a title and message within the allowed lengths." }, { status: 400 });
  }
  const tournament = await prisma.tournament.findUniqueOrThrow({ where: { slug: "kolao-cup-2026" } });
  const announcement = await prisma.announcement.create({ data: { title, content, tournamentId: tournament.id } });
  return NextResponse.json({ ok: true, announcement }, { status: 201 });
}
