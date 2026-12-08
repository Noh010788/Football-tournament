import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const attachment = await prisma.announcementImage.findFirst({
    where: { announcementId: id, announcement: { published: true, tournament: { slug: "kolao-cup-2026" } } },
    select: { contentType: true, image: true }
  });
  if (!attachment) return new NextResponse(null, { status: 404 });
  return new NextResponse(Uint8Array.from(attachment.image).buffer, {
    headers: {
      "Content-Type": attachment.contentType,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'"
    }
  });
}
