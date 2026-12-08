import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { getRasterImageType } from "@/lib/raster-image";
import { galleryVisitorCookie, isGalleryVisitorId } from "@/lib/gallery-visitor";

export const runtime = "nodejs";

const slug = "kolao-cup-2026";
const maxPhotos = 20;
const maxPhotoSize = 5 * 1024 * 1024;
const maxUploadSize = 24 * 1024 * 1024;
const photoOrder = [{ createdAt: "desc" }, { id: "desc" }] as const;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest) {
  const cookie = request.cookies.get(galleryVisitorCookie)?.value;
  const visitorId = isGalleryVisitorId(cookie) ? cookie : randomUUID();
  const photoMetadata = {
    id: true, caption: true,
    _count: { select: { likes: true, comments: true } },
    likes: { where: { visitorId }, select: { photoId: true } }
  } as const;
  const tournament = await prisma.tournament.findUnique({
    where: { slug },
    select: {
      galleryAlbums: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true, title: true,
          photos: { orderBy: [...photoOrder], select: photoMetadata }
        }
      },
      galleryPhotos: {
        where: { albumId: null },
        orderBy: [...photoOrder],
        select: photoMetadata
      }
    }
  });
  if (!tournament) return fail("Tournament not found.", 404);
  const summarize = ({ id, caption, _count, likes }: (typeof tournament.galleryPhotos)[number]) => ({
    id, caption, likeCount: _count.likes, commentCount: _count.comments, liked: likes.length > 0
  });
  const response = NextResponse.json({
    albums: tournament.galleryAlbums.map(({ id, title, photos }) => ({ id, title, photos: photos.map(summarize) })),
    photos: tournament.galleryPhotos.map(summarize)
  }, { headers: { "Cache-Control": "no-store" } });
  if (visitorId !== cookie) {
    response.cookies.set(galleryVisitorCookie, visitorId, {
      httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
      path: "/api/gallery", maxAge: 365 * 24 * 60 * 60
    });
  }
  return response;
}

export async function POST(request: NextRequest) {
  if (!(await isAdminSessionValid())) return fail("Admin sign-in required.", 401);
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    return fail("Choose photos to upload.", 415);
  }
  if (Number(request.headers.get("content-length")) > maxUploadSize + 131072) {
    return fail("Upload up to 24 MB at a time.", 413);
  }

  const form = await request.formData().catch(() => null);
  if (!form) return fail("Could not read the upload.");
  const mode = form.get("mode");
  if (mode !== "single" && mode !== "new" && mode !== "existing") return fail("Choose an upload type.");

  const files = form.getAll("photos").filter((file): file is File => file instanceof File && file.size > 0);
  if (!files.length || files.length > maxPhotos || (mode === "single" && files.length !== 1)) {
    return fail(mode === "single" ? "Choose one photo." : "Choose 1 to 20 photos.");
  }
  if (files.some((file) => file.size > maxPhotoSize) ||
      files.reduce((size, file) => size + file.size, 0) > maxUploadSize) {
    return fail("Photos must be no larger than 5 MB each and 24 MB per upload.", 413);
  }

  const title = String(form.get("title") ?? "").trim();
  const caption = String(form.get("caption") ?? "").trim();
  const targetAlbumId = String(form.get("albumId") ?? "").trim();
  if (mode === "new" && (!title || title.length > 100)) return fail("Enter an album title up to 100 characters.");
  if (mode === "existing" && !targetAlbumId) return fail("Choose an existing album.");
  if (mode === "single" && caption.length > 160) return fail("The photo caption must be 160 characters or fewer.");

  const photos = [];
  for (const [index, file] of files.entries()) {
    const image = new Uint8Array(await file.arrayBuffer());
    const contentType = getRasterImageType(image);
    if (!contentType) return fail(`Photo ${index + 1} must be a PNG, JPEG or WebP image.`);
    photos.push({ image, contentType, caption: mode === "single" && caption ? caption : null });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const tournament = await tx.tournament.findUnique({ where: { slug }, select: { id: true } });
      if (!tournament) return null;
      let albumId: string | null = null;
      if (mode === "new") {
        const album = await tx.galleryAlbum.create({
          data: { title, tournamentId: tournament.id }, select: { id: true }
        });
        albumId = album.id;
      } else if (mode === "existing") {
        const album = await tx.galleryAlbum.findFirst({
          where: { id: targetAlbumId, tournamentId: tournament.id }, select: { id: true }
        });
        if (!album) return null;
        albumId = album.id;
      }
      return tx.galleryPhoto.createMany({
        data: photos.map((photo) => ({ ...photo, tournamentId: tournament.id, albumId }))
      });
    }, { timeout: 20000 });
    if (!result) return fail("The tournament or album was not found.", 404);
    return NextResponse.json({ count: result.count }, { status: 201 });
  } catch {
    return fail("Could not save the photos. Please try again.", 500);
  }
}
