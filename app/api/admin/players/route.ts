import { NextRequest, NextResponse } from "next/server";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  if (!(await isAdminSessionValid())) return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  const teamId = String(body?.teamId ?? "");
  const shirtNumber = body?.shirtNumber === "" || body?.shirtNumber == null ? null : Number(body.shirtNumber);
  const position = String(body?.position ?? "").trim();
  if (!name || !teamId) return NextResponse.json({ error: "Player name and team are required." }, { status: 400 });
  if (shirtNumber !== null && (!Number.isInteger(shirtNumber) || shirtNumber < 0 || shirtNumber > 99)) {
    return NextResponse.json({ error: "Shirt number must be between 0 and 99." }, { status: 400 });
  }
  try {
    const player = await prisma.player.create({ data: { name, teamId, shirtNumber, position: position || null } });
    return NextResponse.json({ ok: true, player }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not add player. Check that the selected team exists." }, { status: 400 });
  }
}
