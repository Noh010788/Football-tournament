import { prisma } from "@/lib/prisma";

export type FeaturedPhoto = { id: string; caption: string | null };

export async function getFeaturedPhotos(): Promise<FeaturedPhoto[]> {
  const photos = await prisma.galleryPhoto.findMany({
    where: { tournament: { slug: "kolao-cup-2026" } },
    select: { id: true, caption: true }
  });

  for (let index = photos.length - 1; index > 0; index--) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [photos[index], photos[randomIndex]] = [photos[randomIndex], photos[index]];
  }

  return photos;
}
