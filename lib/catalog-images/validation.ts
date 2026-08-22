import { AdminAuthError } from "../admin/auth/errors.ts";

export const MAX_CATALOG_IMAGE_BYTES = 8 * 1024 * 1024;

export function parseCatalogImageDimensions(bytes: Buffer, contentType: string) {
  if (contentType === "image/png") {
    if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47) throw new AdminAuthError("INVALID_REQUEST", "The image file is invalid.", 400);
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (contentType === "image/jpeg" || contentType === "image/jpg") {
    let offset = 2;
    while (offset < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      const length = bytes.readUInt16BE(offset + 2);
      if ([0xc0, 0xc1, 0xc2, 0xc3].includes(marker)) return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
      offset += 2 + length;
    }
    throw new AdminAuthError("INVALID_REQUEST", "The image file is invalid.", 400);
  }
  if (contentType === "image/webp") {
    if (bytes.length < 16 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") throw new AdminAuthError("INVALID_REQUEST", "The image file is invalid.", 400);
    const chunk = bytes.toString("ascii", 12, 16);
    if (chunk === "VP8X" && bytes.length >= 30) return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
    if (chunk === "VP8 " && bytes.length >= 30) return { width: bytes.readUInt16LE(26), height: bytes.readUInt16LE(24) };
    if (chunk === "VP8L" && bytes.length >= 25) {
      const bits = bytes.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    throw new AdminAuthError("INVALID_REQUEST", "The image dimensions could not be verified.", 400);
  }
  throw new AdminAuthError("INVALID_REQUEST", "The image format is not supported.", 400);
}
