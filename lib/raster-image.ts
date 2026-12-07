export function getRasterImageType(image: Uint8Array) {
  const hasBytes = (offset: number, signature: number[]) =>
    signature.every((byte, index) => image[offset + index] === byte);

  if (hasBytes(0, [137, 80, 78, 71, 13, 10, 26, 10])) return "image/png";
  if (hasBytes(0, [255, 216, 255])) return "image/jpeg";
  if (hasBytes(0, [82, 73, 70, 70]) && hasBytes(8, [87, 69, 66, 80])) return "image/webp";
  return null;
}
