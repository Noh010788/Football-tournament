const maxLogoBytes = 1024 * 1024;
export const teamLogoAccept = "image/png,image/jpeg,image/webp";

export class TeamLogoError extends Error {}

export async function readTeamLogo(file: FormDataEntryValue | null) {
  if (file === null || (file instanceof File && !file.name && !file.size)) return null;
  if (!(file instanceof File) || file.size === 0 || file.size > maxLogoBytes) {
    throw new TeamLogoError("Choose a PNG, JPEG or WebP logo up to 1 MB.");
  }

  const image = new Uint8Array(await file.arrayBuffer());
  const hasBytes = (offset: number, signature: number[]) =>
    signature.every((byte, index) => image[offset + index] === byte);
  let contentType: string;
  if (hasBytes(0, [137, 80, 78, 71, 13, 10, 26, 10])) contentType = "image/png";
  else if (hasBytes(0, [255, 216, 255])) contentType = "image/jpeg";
  else if (hasBytes(0, [82, 73, 70, 70]) && hasBytes(8, [87, 69, 66, 80])) contentType = "image/webp";
  else throw new TeamLogoError("The logo must be a PNG, JPEG or WebP image.");

  return { contentType, image };
}
