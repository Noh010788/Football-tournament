import { NextResponse } from "next/server";
import { getTournamentData } from "@/lib/tournament";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getTournamentData();
    if (!data) return NextResponse.json({ error: "Tournament data is not initialized." }, { status: 503 });
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Unable to load tournament data." }, { status: 503 });
  }
}
