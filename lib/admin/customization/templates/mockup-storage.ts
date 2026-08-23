import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AdminAuthError } from "@/lib/admin/auth/errors";

const MOCKUP_KEY = /^[a-f0-9]{32}\.(?:png|jpg|jpeg|webp)$/;

function validateKey(key: string) {
  if (!MOCKUP_KEY.test(key)) throw new AdminAuthError("INVALID_REQUEST", "The mockup reference is invalid.", 400);
  return key;
}

export const MAX_TEMPLATE_MOCKUP_BYTES = 8 * 1024 * 1024;

export function parseMockupImageDimensions(bytes: Buffer, contentType: string) {
  if (contentType === "image/png") {
    if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47) throw new AdminAuthError("INVALID_REQUEST", "The mockup image is invalid.", 400);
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
    throw new AdminAuthError("INVALID_REQUEST", "The mockup image is invalid.", 400);
  }
  if (contentType === "image/webp") {
    if (bytes.length < 16 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") throw new AdminAuthError("INVALID_REQUEST", "The mockup image is invalid.", 400);
    const chunk = bytes.toString("ascii", 12, 16);
    if (chunk === "VP8X" && bytes.length >= 30) return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
    if (chunk === "VP8 " && bytes.length >= 30) return { width: bytes.readUInt16LE(26), height: bytes.readUInt16LE(24) };
    if (chunk === "VP8L" && bytes.length >= 25) {
      const bits = bytes.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    throw new AdminAuthError("INVALID_REQUEST", "The mockup dimensions could not be verified.", 400);
  }
  throw new AdminAuthError("INVALID_REQUEST", "The mockup format is not supported.", 400);
}

function storageRoot() {
  return path.resolve(".data/template-mockups");
}

function resolvePath(key: string) {
  const safeKey = validateKey(key);
  const file = path.resolve(storageRoot(), safeKey);
  if (!file.startsWith(`${storageRoot()}${path.sep}`)) throw new AdminAuthError("INVALID_REQUEST", "The mockup reference is invalid.", 400);
  return file;
}

export function mockupStorage() {
  return {
    async write(key: string, bytes: Buffer, contentType: string) {
      const file = resolvePath(key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes, { flag: "wx" });
      await writeFile(`${file}.type`, contentType, { flag: "wx" });
    },
    async read(key: string) {
      const file = resolvePath(key);
      try {
        return { bytes: await readFile(file), contentType: (await readFile(`${file}.type`, "utf8")).trim() };
      } catch {
        throw new AdminAuthError("NOT_FOUND", "The mockup could not be found.", 404);
      }
    },
    async remove(key: string) {
      const file = resolvePath(key);
      await Promise.all([rm(file, { force: true }), rm(`${file}.type`, { force: true })]);
    },
  };
}

export function createMockupStorageKey(contentType: string) {
  const ext = contentType === "image/png" ? "png" : contentType === "image/jpeg" || contentType === "image/jpg" ? "jpg" : contentType === "image/webp" ? "webp" : null;
  if (!ext) throw new AdminAuthError("INVALID_REQUEST", "The mockup format is not supported.", 400);
  return `${randomBytes(16).toString("hex")}.${ext}`;
}

export function mockupStorageUrl(key: string) {
  return `/api/customization-mockups/${key}`;
}

export function mockupStorageDigest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function mockupStorageExists(key: string) {
  const file = resolvePath(key);
  try {
    const [{ size }, type] = await Promise.all([stat(file), readFile(`${file}.type`, "utf8")]);
    return { byteSize: size, contentType: type.trim(), sha256: mockupStorageDigest(await readFile(file)) };
  } catch {
    return null;
  }
}
