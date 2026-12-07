import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const photo = await prisma.galleryPhoto.findFirst({
    where: { id, tournament: { slug: "kolao-cup-2026" } },
    select: { contentType: true, image: true }
  });
  if (!photo) return new NextResponse(null, { status: 404 });
  return new NextResponse(Uint8Array.from(photo.image).buffer, {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'"
    }
  });
}
