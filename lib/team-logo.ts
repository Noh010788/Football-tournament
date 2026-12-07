import { getRasterImageType } from "./raster-image";

const maxLogoBytes = 1024 * 1024;
export const teamLogoAccept = "image/png,image/jpeg,image/webp";

export class TeamLogoError extends Error {}

export async function readTeamLogo(file: FormDataEntryValue | null) {
  if (file === null || (file instanceof File && !file.name && !file.size)) return null;
  if (!(file instanceof File) || file.size === 0 || file.size > maxLogoBytes) {
    throw new TeamLogoError("Choose a PNG, JPEG or WebP logo up to 1 MB.");
  }

  const image = new Uint8Array(await file.arrayBuffer());
  const contentType = getRasterImageType(image);
  if (!contentType) throw new TeamLogoError("The logo must be a PNG, JPEG or WebP image.");

  return { contentType, image };
}
