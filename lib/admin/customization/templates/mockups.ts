import "server-only";
import { Prisma } from "@/lib/generated/prisma/client";
import { AdminAuthError } from "@/lib/admin/auth/errors";
import type { AdminPrincipal } from "@/lib/admin/auth/types";
import { recordAuditEvent } from "@/lib/admin/audit";
import { prisma } from "@/lib/prisma";
import { createMockupStorageKey, mockupStorage, mockupStorageUrl, parseMockupImageDimensions } from "./mockup-storage";

type MockupSurface = "front" | "back";

function normalizeSurface(value: string) {
  const surface = value.trim().toLowerCase();
  if (surface !== "front" && surface !== "back") throw new AdminAuthError("INVALID_REQUEST", "Surface is invalid.", 400);
  return surface as MockupSurface;
}

function parseCustomerMockups(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { surfaces: {} as Record<string, unknown> };
  const record = value as Record<string, unknown>;
  const surfaces = record.surfaces && typeof record.surfaces === "object" && !Array.isArray(record.surfaces) ? record.surfaces as Record<string, unknown> : {};
  return { ...record, surfaces };
}

function replaceSurfaceValue(current: unknown, surface: MockupSurface, next: unknown) {
  const existing = parseCustomerMockups(current);
  return { ...existing, surfaces: { ...existing.surfaces, [surface]: next } };
}

function removeSurfaceValue(current: unknown, surface: MockupSurface) {
  const existing = parseCustomerMockups(current);
  const surfaces = { ...existing.surfaces };
  delete surfaces[surface];
  return { ...existing, surfaces };
}

function resolveSurfaceEntry(mockups: unknown, surface: MockupSurface) {
  const existing = parseCustomerMockups(mockups);
  const entry = existing.surfaces[surface];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  return entry as Record<string, unknown>;
}

export async function getTemplateMockupSurface(templateId: string, surface: MockupSurface) {
  const template = await prisma.productCustomizationTemplate.findUnique({
    where: { id: templateId },
    select: { id: true, version: true, customerMockups: true, physicalWidthMm: true, physicalHeightMm: true, printAreas: { select: { id: true, printAreaKey: true, displayName: true, surfaceKey: true, physicalWidthMm: true, physicalHeightMm: true, normalizedBounds: true }, orderBy: { sortOrder: "asc" } } },
  });
  if (!template) return null;
  const area = template.printAreas.find((printArea) => normalizeSurface(printArea.surfaceKey) === surface) ?? null;
  const entry = resolveSurfaceEntry(template.customerMockups, surface);
  return {
    template,
    area,
    entry,
    assetUrl: entry && typeof entry.assetKey === "string" ? mockupStorageUrl(entry.assetKey) : null,
  };
}

export async function updateTemplateMockupSurface(principal: AdminPrincipal, input: Readonly<{ templateId: string; surface: MockupSurface; file: File }>) {
  const surface = normalizeSurface(input.surface);
  const file = input.file;
  const allowed = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
  if (!allowed.has(file.type)) throw new AdminAuthError("INVALID_REQUEST", "The mockup format is not supported.", 400);
  if (file.size < 1 || file.size > 8 * 1024 * 1024) throw new AdminAuthError("INVALID_REQUEST", "The mockup file is too large.", 400);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length !== file.size) throw new AdminAuthError("INVALID_REQUEST", "The mockup upload is invalid.", 400);
  const inspected = parseMockupImageDimensions(bytes, file.type);
  const storageKey = createMockupStorageKey(file.type);
  const storage = mockupStorage();
  await storage.write(storageKey, bytes, file.type);

  try {
    return await prisma.$transaction(async (tx) => {
      const template = await tx.productCustomizationTemplate.findUnique({ where: { id: input.templateId }, select: { id: true, version: true, customerMockups: true, defaultForProducts: { select: { id: true }, take: 1 }, overrideForVariants: { select: { id: true }, take: 1 }, designs: { select: { id: true }, take: 1 } } });
      if (!template) throw new AdminAuthError("NOT_FOUND", "Customization Template was not found.", 404);
      if (template.defaultForProducts.length || template.overrideForVariants.length || template.designs.length) throw new AdminAuthError("CONFLICT", "Referenced template versions are immutable.", 409);
      const previous = resolveSurfaceEntry(template.customerMockups, surface);
      const nextMockups = replaceSurfaceValue(template.customerMockups, surface, { assetKey: storageKey, width: inspected.width, height: inspected.height, uploadedAt: new Date().toISOString() });
      const updated = await tx.productCustomizationTemplate.update({ where: { id: input.templateId }, data: { customerMockups: nextMockups as Prisma.InputJsonValue, version: { increment: 1 } }, select: { id: true, templateKey: true, version: true, customerMockups: true } });
      await recordAuditEvent(tx as never, principal, { action: previous ? "customization.mockup_replaced" : "customization.mockup_uploaded", resourceType: "ProductCustomizationTemplate", resourceId: updated.id, metadata: { templateId: updated.id, surface, assetKey: storageKey, width: inspected.width, height: inspected.height } });
      if (previous?.assetKey && typeof previous.assetKey === "string" && previous.assetKey !== storageKey) await storage.remove(previous.assetKey).catch(() => undefined);
      return { id: updated.id, templateKey: updated.templateKey, version: updated.version, customerMockups: updated.customerMockups };
    });
  } catch (error) {
    await storage.remove(storageKey).catch(() => undefined);
    throw error;
  }
}

export async function removeTemplateMockupSurface(principal: AdminPrincipal, input: Readonly<{ templateId: string; surface: MockupSurface }>) {
  const surface = normalizeSurface(input.surface);
  return prisma.$transaction(async (tx) => {
    const template = await tx.productCustomizationTemplate.findUnique({ where: { id: input.templateId }, select: { id: true, version: true, customerMockups: true, defaultForProducts: { select: { id: true }, take: 1 }, overrideForVariants: { select: { id: true }, take: 1 }, designs: { select: { id: true }, take: 1 } } });
    if (!template) throw new AdminAuthError("NOT_FOUND", "Customization Template was not found.", 404);
    if (template.defaultForProducts.length || template.overrideForVariants.length || template.designs.length) throw new AdminAuthError("CONFLICT", "Referenced template versions are immutable.", 409);
    const current = resolveSurfaceEntry(template.customerMockups, surface);
    if (!current) return { id: template.id, version: template.version, customerMockups: template.customerMockups };
    const nextMockups = removeSurfaceValue(template.customerMockups, surface);
    const updated = await tx.productCustomizationTemplate.update({ where: { id: input.templateId }, data: { customerMockups: nextMockups as Prisma.InputJsonValue, version: { increment: 1 } }, select: { id: true, templateKey: true, version: true, customerMockups: true } });
    await recordAuditEvent(tx as never, principal, { action: "customization.mockup_removed", resourceType: "ProductCustomizationTemplate", resourceId: updated.id, metadata: { templateId: updated.id, surface, assetKey: typeof current.assetKey === "string" ? current.assetKey : null } });
    if (typeof current.assetKey === "string") await mockupStorage().remove(current.assetKey).catch(() => undefined);
    return { id: updated.id, templateKey: updated.templateKey, version: updated.version, customerMockups: updated.customerMockups };
  });
}
