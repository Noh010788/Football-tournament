import { NextRequest, NextResponse } from "next/server";
import { isAdminSessionValid } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { getRasterImageType } from "@/lib/raster-image";

const maxImageSize = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  if (!(await isAdminSessionValid())) return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
  if (multipart && Number(request.headers.get("content-length")) > maxImageSize + 65536) {
    return NextResponse.json({ error: "Announcement images must be 5 MB or smaller." }, { status: 413 });
  }
  const form = multipart ? await request.formData().catch(() => null) : null;
  const body = multipart ? form && Object.fromEntries(form) : await request.json().catch(() => null);
  const title = String(body?.title ?? "").trim();
  const content = String(body?.content ?? "").trim();
  if (!title || !content || title.length > 120 || content.length > 1000) {
    return NextResponse.json({ error: "Enter a title and message within the allowed lengths." }, { status: 400 });
  }
  const file = form?.get("image");
  if (file instanceof File && file.size > maxImageSize) {
    return NextResponse.json({ error: "Announcement images must be 5 MB or smaller." }, { status: 413 });
  }
  try {
    const image = file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null;
    const contentType = image ? getRasterImageType(image) : null;
    if ((typeof file === "string" && file) || (image && !contentType)) {
      return NextResponse.json({ error: "Choose a PNG, JPEG or WebP image." }, { status: 400 });
    }
    const tournament = await prisma.tournament.findUniqueOrThrow({ where: { slug: "kolao-cup-2026" } });
    const announcement = await prisma.announcement.create({
      data: {
        title, content, tournamentId: tournament.id,
        ...(image && contentType ? { image: { create: { image, contentType } } } : {})
      }
    });
    return NextResponse.json({ ok: true, announcement }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not publish the announcement. Please try again." }, { status: 500 });
  }
}
