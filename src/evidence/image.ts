/** Recognise an image from its bytes and read its size, so nothing else is stored as one. */
export type ImageInfo = {
  type: "png" | "jpeg" | "gif" | "webp";
  width: number;
  height: number;
};

export function imageInfo(b: Buffer): ImageInfo | undefined {
  if (b.length < 24) return undefined;
  if (b.readUInt32BE(0) === 0x89504e47)
    return {
      type: "png",
      width: b.readUInt32BE(16),
      height: b.readUInt32BE(20),
    };
  if (b.toString("ascii", 0, 3) === "GIF")
    return { type: "gif", width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  if (
    b.toString("ascii", 0, 4) === "RIFF" &&
    b.toString("ascii", 8, 12) === "WEBP"
  ) {
    const chunk = b.toString("ascii", 12, 16);
    if (chunk === "VP8X")
      return {
        type: "webp",
        width: 1 + b.readUIntLE(24, 3),
        height: 1 + b.readUIntLE(27, 3),
      };
    if (chunk === "VP8L") {
      const bits = b.readUInt32LE(21);
      return {
        type: "webp",
        width: 1 + (bits & 0x3fff),
        height: 1 + ((bits >> 14) & 0x3fff),
      };
    }
    if (chunk === "VP8 ")
      return {
        type: "webp",
        width: b.readUInt16LE(26) & 0x3fff,
        height: b.readUInt16LE(28) & 0x3fff,
      };
    return undefined;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return undefined;
      const marker = b[i + 1] as number;
      const len = b.readUInt16BE(i + 2);
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        return {
          type: "jpeg",
          height: b.readUInt16BE(i + 5),
          width: b.readUInt16BE(i + 7),
        };
      }
      i += 2 + len;
    }
  }
  return undefined;
}

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

/** The check every image passes before it is stored. Returns the reason it fails, or undefined. */
export function rejectImage(b: Buffer): string | undefined {
  const info = imageInfo(b);
  if (!info) return "not a PNG, JPEG, GIF or WebP image";
  if (b.length > MAX_IMAGE_BYTES) return "larger than 15 MB";
  if (info.width < 64 || info.height < 64)
    return `too small (${info.width}×${info.height})`;
  if (b.length < 1500) return "almost empty (under 1.5 KB)";
  return undefined;
}
