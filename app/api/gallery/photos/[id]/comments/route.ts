import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeStaffCode } from "@/lib/roster-workbook";

type Context = { params: Promise<{ id: string }> };

const commentFields = { id: true, authorName: true, message: true } as const;
const noCache = { headers: { "Cache-Control": "no-store" } };
const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { ...noCache, status });

async function getRosterNames(staffCodes: string[]) {
  const names = new Map<string, string | null>();
  if (!staffCodes.length) return names;
  const players = await prisma.player.findMany({
    where: { staffCode: { in: staffCodes }, team: { tournament: { slug: "kolao-cup-2026" } } },
    select: { staffCode: true, name: true }
  });
  for (const { staffCode, name } of players) {
    const shirtName = name.trim();
    if (staffCode && shirtName) {
      names.set(staffCode, names.has(staffCode) && names.get(staffCode) !== shirtName ? null : shirtName);
    }
  }
  return names;
}

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const photo = await prisma.galleryPhoto.findFirst({
    where: { id, tournament: { slug: "kolao-cup-2026" } },
    select: {
      comments: {
        select: { ...commentFields, authorStaffCode: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }]
      }
    }
  });
  if (!photo) return fail("Photo not found.", 404);
  const staffCodes = [...new Set(photo.comments.flatMap(({ authorStaffCode }) => authorStaffCode ? [authorStaffCode] : []))];
  const legacyNames = [...new Set(photo.comments.flatMap(({ authorName, authorStaffCode }) => authorStaffCode ? [] : [authorName]))];
  const staff = staffCodes.length || legacyNames.length ? await prisma.staffMember.findMany({
    where: { OR: [{ code: { in: staffCodes } }, { name: { in: legacyNames } }] },
    select: { code: true, name: true }
  }) : [];
  const staffByCode = new Map(staff.map(({ code, name }) => [code, name?.trim()]));
  // Older comments only have a name snapshot. Link it only when exactly one staff record matches.
  const legacyCodes = new Map<string, string | null>();
  for (const { code, name } of staff) {
    if (name) legacyCodes.set(name, legacyCodes.has(name) ? null : code);
  }
  const rosterNames = await getRosterNames([...new Set([
    ...staffCodes,
    ...[...legacyCodes.values()].filter((code): code is string => code !== null)
  ])]);
  const comments = photo.comments.map(({ id, message, authorName, authorStaffCode }) => {
    const code = authorStaffCode ?? legacyCodes.get(authorName);
    const name = code ? rosterNames.get(code) || staffByCode.get(code) || authorName : authorName;
    return { id, message, authorName: name };
  });
  return NextResponse.json({ comments }, noCache);
}

export async function POST(request: Request, { params }: Context) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return fail("Send the staff code and the comment.", 415);
  }
  const body = await request.json().catch(() => null);
  const staffCode = typeof body?.staffCode === "string" ? normalizeStaffCode(body.staffCode) : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!staffCode || staffCode.length > 64 || !message || message.length > 500) {
    return fail("Enter a staff code and a comment of 1–500 characters.", 400);
  }

  const { id } = await params;
  try {
    const [photo, staff] = await Promise.all([
      prisma.galleryPhoto.findFirst({
        where: { id, tournament: { slug: "kolao-cup-2026" } },
        select: { id: true }
      }),
      prisma.staffMember.findUnique({ where: { code: staffCode }, select: { name: true } })
    ]);
    if (!photo) return fail("Photo not found.", 404);
    const authorName = staff?.name?.trim();
    if (!authorName) return fail("Could not match that staff code to a staff member.", 422);

    const rosterNames = await getRosterNames([staffCode]);
    const comment = await prisma.galleryPhotoComment.create({
      data: { photoId: photo.id, authorName, authorStaffCode: staffCode, message },
      select: commentFields
    });
    return NextResponse.json({
      comment: { ...comment, authorName: rosterNames.get(staffCode) || comment.authorName }
    }, { ...noCache, status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return fail("Photo not found.", 404);
    }
    return fail("Could not post the comment. Please try again.", 500);
  }
}
