import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { galleryVisitorCookie, isGalleryVisitorId } from "@/lib/gallery-visitor";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const visitorId = request.cookies.get(galleryVisitorCookie)?.value;
  if (!isGalleryVisitorId(visitorId)) {
    return NextResponse.json({ error: "Reload the gallery with cookies enabled to like a photo." }, { status: 400 });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return NextResponse.json({ error: "Send a like status." }, { status: 415 });
  }
  const body = await request.json().catch(() => null);
  const liked = body?.liked;
  if (typeof liked !== "boolean") {
    return NextResponse.json({ error: "Send a like status." }, { status: 400 });
  }

  const { id: photoId } = await params;
  const notFound = () => NextResponse.json({ error: "Photo not found." }, { status: 404 });
  try {
    const likeCount = await prisma.$transaction(async (tx) => {
      const photo = await tx.galleryPhoto.findFirst({
        where: { id: photoId, tournament: { slug: "kolao-cup-2026" } }, select: { id: true }
      });
      if (!photo) return null;
      const like = { photoId, visitorId };
      if (liked) await tx.galleryPhotoLike.createMany({ data: [like], skipDuplicates: true });
      else await tx.galleryPhotoLike.deleteMany({ where: like });
      return tx.galleryPhotoLike.count({ where: { photoId } });
    });
    if (likeCount === null) return notFound();
    return NextResponse.json({ liked, likeCount });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") return notFound();
    return NextResponse.json({ error: "Could not save the like. Please try again." }, { status: 500 });
  }
}
