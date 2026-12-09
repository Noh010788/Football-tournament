import { NextResponse } from "next/server";
import { getFeaturedPhotos } from "@/lib/featured-gallery";

export async function GET() {
  const photos = await getFeaturedPhotos();
  return NextResponse.json({ photos }, { headers: { "Cache-Control": "no-store" } });
}
