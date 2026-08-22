import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { AdminAuthError } from "@/lib/admin/auth/errors";
import { recordAuditEvent } from "@/lib/admin/audit";
import type { AdminPrincipal } from "@/lib/admin/auth/types";
import { catalogImageStorage } from "./storage";

export const MAX_CATALOG_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);

function extFromMime(contentType: string) {
  if (contentType === "image/png") return "png";
  if (contentType === "image/jpeg" || contentType === "image/jpg") return "jpg";
  if (contentType === "image/webp") return "webp";
  return null;
}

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

function normalizeAltText(value: string | null | undefined) {
  const text = (value ?? "").trim();
  if (text.length > 240) throw new AdminAuthError("INVALID_REQUEST", "Alt text is too long.", 400);
  return text;
}

async function toBuffer(file: File) {
  return Buffer.from(await file.arrayBuffer());
}

export async function listProductImages(productId: string) {
  return prisma.productImage.findMany({ where: { productId }, orderBy: [{ position: "asc" }, { id: "asc" }] });
}

export async function addProductImage(input: { productId: string; role: "CARD" | "GALLERY" | "FRONT" | "BACK" | "DETAIL"; altText?: string; file: File }, principal: AdminPrincipal) {
  const file = input.file;
  if (!ALLOWED.has(file.type)) throw new AdminAuthError("INVALID_REQUEST", "The image format is not supported.", 400);
  if (file.size < 1 || file.size > MAX_CATALOG_IMAGE_BYTES) throw new AdminAuthError("INVALID_REQUEST", "The image file is too large.", 400);
  const bytes = await toBuffer(file);
  if (bytes.length !== file.size) throw new AdminAuthError("INVALID_REQUEST", "The image upload is invalid.", 400);
  const ext = extFromMime(file.type);
  if (!ext) throw new AdminAuthError("INVALID_REQUEST", "The image format is not supported.", 400);
  const dimensions = parseCatalogImageDimensions(bytes, file.type);
  const product = await prisma.product.findUnique({ where: { id: input.productId }, select: { id: true } });
  if (!product) throw new AdminAuthError("NOT_FOUND", "The product could not be found.", 404);
  const imageId = randomBytes(16).toString("hex");
  const storageKey = `${imageId}.${ext}`;
  const storage = catalogImageStorage();
  await storage.write(storageKey, bytes, file.type);
  try {
    const nextPosition = (await prisma.productImage.aggregate({ where: { productId: input.productId }, _max: { position: true } }))._max.position ?? -1;
    const image = await prisma.productImage.create({ data: { id: imageId, productId: input.productId, role: input.role, url: `/api/catalog-images/${storageKey}`, altText: normalizeAltText(input.altText), position: nextPosition + 1 }, select: { id: true, productId: true, role: true, url: true, altText: true, position: true, productVariantId: true } });
    await recordAuditEvent(prisma, principal, { action: "catalog.image_added", resourceType: "ProductImage", resourceId: image.id, metadata: { productId: image.productId, role: image.role, position: image.position, width: dimensions.width, height: dimensions.height } });
    return image;
  } catch (error) {
    await storage.remove(storageKey).catch(() => {});
    throw error;
  }
}

export async function updateProductImage(input: { productId: string; imageId: string; altText?: string; role?: "CARD" | "GALLERY" | "FRONT" | "BACK" | "DETAIL"; position?: number }, principal: AdminPrincipal) {
  const current = await prisma.productImage.findFirst({ where: { id: input.imageId, productId: input.productId }, select: { id: true, productId: true, role: true, altText: true, position: true } });
  if (!current) throw new AdminAuthError("NOT_FOUND", "The image could not be found.", 404);
  const nextPosition = input.position === undefined ? current.position : Math.max(0, Math.floor(input.position));
  const image = await prisma.productImage.update({ where: { id: current.id }, data: { ...(input.role ? { role: input.role } : {}), ...(input.altText !== undefined ? { altText: normalizeAltText(input.altText) } : {}), position: nextPosition }, select: { id: true, productId: true, role: true, url: true, altText: true, position: true, productVariantId: true } });
  await recordAuditEvent(prisma, principal, { action: "catalog.image_updated", resourceType: "ProductImage", resourceId: image.id, metadata: { productId: image.productId, role: image.role, position: image.position } });
  return image;
}

export async function removeProductImage(input: { productId: string; imageId: string }, principal: AdminPrincipal) {
  const current = await prisma.productImage.findFirst({ where: { id: input.imageId, productId: input.productId }, select: { id: true, url: true, position: true } });
  if (!current) throw new AdminAuthError("NOT_FOUND", "The image could not be found.", 404);
  await prisma.$transaction(async (tx) => {
    await tx.productImage.delete({ where: { id: current.id } });
    const remaining = await tx.productImage.findMany({ where: { productId: input.productId }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { id: true } });
    await Promise.all(remaining.map((row, index) => tx.productImage.update({ where: { id: row.id }, data: { position: index } })));
    await recordAuditEvent(tx, principal, { action: "catalog.image_removed", resourceType: "ProductImage", resourceId: current.id, metadata: { productId: input.productId, position: current.position } });
  });
  const storageKey = current.url.split("/").pop();
  if (storageKey) await catalogImageStorage().remove(storageKey).catch(() => {});
}

export async function moveProductImage(input: { productId: string; imageId: string; direction: "up" | "down" }, principal: AdminPrincipal) {
  const images = await prisma.productImage.findMany({ where: { productId: input.productId }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { id: true, position: true } });
  const index = images.findIndex((image) => image.id === input.imageId);
  if (index < 0) throw new AdminAuthError("NOT_FOUND", "The image could not be found.", 404);
  const targetIndex = input.direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= images.length) return { moved: false as const };
  const next = [...images];
  [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
  await prisma.$transaction(async (tx) => {
    for (const [position, image] of next.entries()) await tx.productImage.update({ where: { id: image.id }, data: { position } });
    await recordAuditEvent(tx, principal, { action: "catalog.image_updated", resourceType: "ProductImage", resourceId: input.imageId, metadata: { productId: input.productId, direction: input.direction, position: targetIndex } });
  });
  return { moved: true as const };
}
