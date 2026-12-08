import { NextResponse } from "next/server";
import { isAdminSessionValid } from "@/lib/admin-auth";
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
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'"
    }
  });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminSessionValid())) {
    return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  }
  const { id } = await params;
  try {
    await prisma.galleryPhoto.deleteMany({
      where: { id, tournament: { slug: "kolao-cup-2026" } }
    });
    return new NextResponse(null, { status: 204 });
  } catch {
    return NextResponse.json({ error: "Could not delete the photo. Please try again." }, { status: 500 });
  }
}
