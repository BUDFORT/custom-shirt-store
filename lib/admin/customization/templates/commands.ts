import "server-only";
import { Prisma } from "@/lib/generated/prisma/client";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import type { ProductFamily, CustomizationOrientation } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { recordAuditEvent } from "@/lib/admin/audit";
import { AdminAuthError } from "@/lib/admin/auth/errors";
import type { AdminPrincipal } from "@/lib/admin/auth/types";

type PrintAreaInput = Readonly<{
  printAreaKey: string;
  displayName: string;
  surfaceKey: string;
  physicalWidthMm: number;
  physicalHeightMm: number;
  sortOrder: number;
}>;

type CreateTemplateInput = Readonly<{
  templateKey: string;
  displayName: string;
  productFamily: ProductFamily;
  orientation: CustomizationOrientation;
  physicalWidthMm: number;
  physicalHeightMm: number;
  decorationMethod: string;
  outputMetadata?: unknown | null;
  customerMockups?: unknown | null;
  printAreas: ReadonlyArray<PrintAreaInput>;
}>;

type UpdatePrintAreaInput = Readonly<{
  templateId: string;
  printAreaId: string;
  printAreaKey: string;
  displayName: string;
  surfaceKey: string;
  physicalWidthMm: number;
  physicalHeightMm: number;
  normalizedBounds: unknown;
  allowedLayerTypes: ReadonlyArray<string>;
  sortOrder: number;
}>;

type UpdateTemplateMockupsInput = Readonly<{
  templateId: string;
  customerMockups: unknown | null;
}>;

const templateKeyPattern = /^[A-Z0-9][A-Z0-9_-]{1,79}$/i;

function asNumber(value: unknown, label: string) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new AdminAuthError("INVALID_REQUEST", `${label} must be a positive number.`, 400);
  return number;
}

function normalizeKey(value: string) {
  return value.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, "-");
}

function validateTemplateInput(input: CreateTemplateInput) {
  const templateKey = normalizeKey(input.templateKey);
  const displayName = input.displayName.trim();
  const decorationMethod = input.decorationMethod.trim();
  if (!templateKeyPattern.test(templateKey)) throw new AdminAuthError("INVALID_REQUEST", "Template key is invalid.", 400);
  if (!displayName) throw new AdminAuthError("INVALID_REQUEST", "Display name is required.", 400);
  if (!decorationMethod) throw new AdminAuthError("INVALID_REQUEST", "Decoration method is required.", 400);
  if (!input.printAreas.length) throw new AdminAuthError("INVALID_REQUEST", "At least one print area is required.", 400);
  return {
    templateKey,
    displayName,
    decorationMethod,
    physicalWidthMm: asNumber(input.physicalWidthMm, "Physical width"),
    physicalHeightMm: asNumber(input.physicalHeightMm, "Physical height"),
    printAreas: input.printAreas.map((area) => ({
      printAreaKey: area.printAreaKey.trim(),
      displayName: area.displayName.trim(),
      surfaceKey: area.surfaceKey.trim(),
      physicalWidthMm: asNumber(area.physicalWidthMm, "Print area width"),
      physicalHeightMm: asNumber(area.physicalHeightMm, "Print area height"),
      sortOrder: Number.isInteger(area.sortOrder) ? area.sortOrder : Math.floor(asNumber(area.sortOrder, "Print area sort order")),
    })),
  };
}

export async function createCustomizationTemplate(principal: AdminPrincipal, input: CreateTemplateInput) {
  const data = validateTemplateInput(input);
  const printAreaKeys = new Set(data.printAreas.map((area) => area.printAreaKey));
  if (printAreaKeys.size !== data.printAreas.length) throw new AdminAuthError("INVALID_REQUEST", "Print area keys must be unique.", 400);
  try {
    return await prisma.$transaction(async (tx) => {
      const outputMetadata = input.outputMetadata === null || input.outputMetadata === undefined ? Prisma.JsonNull : (input.outputMetadata as Prisma.InputJsonValue);
      const customerMockups = input.customerMockups === null || input.customerMockups === undefined ? Prisma.JsonNull : (input.customerMockups as Prisma.InputJsonValue);
      const version = 1;
      const row = await tx.productCustomizationTemplate.create({
        data: {
          templateKey: data.templateKey,
          version,
          productFamily: input.productFamily,
          displayName: data.displayName,
          physicalWidthMm: data.physicalWidthMm,
          physicalHeightMm: data.physicalHeightMm,
          orientation: input.orientation,
          decorationMethod: data.decorationMethod,
          outputMetadata,
          customerMockups,
          printAreas: {
            create: data.printAreas.map((area) => ({
              printAreaKey: area.printAreaKey,
              displayName: area.displayName,
              surfaceKey: area.surfaceKey,
              physicalWidthMm: area.physicalWidthMm,
              physicalHeightMm: area.physicalHeightMm,
              normalizedBounds: { x: 0, y: 0, width: 1, height: 1 },
              safeZone: Prisma.JsonNull,
              bleedZone: Prisma.JsonNull,
              allowedLayerTypes: ["artwork", "text"],
              maxArtworkWidthMm: null,
              maxArtworkHeightMm: null,
              outputRequirements: Prisma.JsonNull,
              sortOrder: area.sortOrder,
            })),
          },
        },
        select: { id: true, templateKey: true, version: true, displayName: true },
      });
      await recordAuditEvent(tx as never, principal, { action: "customization.template_created", resourceType: "ProductCustomizationTemplate", resourceId: row.id, metadata: { templateId: row.id, templateKey: row.templateKey, version: row.version, printAreaCount: data.printAreas.length } });
      return row;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new AdminAuthError("DUPLICATE_TEMPLATE_KEY", "A template with this key and version already exists.", 409);
    throw error;
  }
}

async function assertTemplateMutable(tx: Pick<PrismaClient, "productCustomizationTemplate">, templateId: string) {
  const template = await tx.productCustomizationTemplate.findUnique({ where: { id: templateId }, select: { id: true, defaultForProducts: { select: { id: true }, take: 1 }, overrideForVariants: { select: { id: true }, take: 1 }, designs: { select: { id: true }, take: 1 } } });
  if (!template) throw new AdminAuthError("NOT_FOUND", "Customization Template was not found.", 404);
  if (template.defaultForProducts.length || template.overrideForVariants.length || template.designs.length) throw new AdminAuthError("CONFLICT", "Referenced template versions are immutable.", 409);
}

export async function addCustomizationPrintArea(principal: AdminPrincipal, input: UpdatePrintAreaInput) {
  return prisma.$transaction(async (tx) => {
    await assertTemplateMutable(tx, input.templateId);
    const existing = await tx.customizationPrintArea.findUnique({ where: { id: input.printAreaId }, select: { id: true, templateId: true } });
    if (existing) throw new AdminAuthError("INVALID_REQUEST", "Print area already exists.", 400);
    const normalizedBounds = input.normalizedBounds as Prisma.InputJsonValue;
    return tx.customizationPrintArea.create({
      data: {
        templateId: input.templateId,
        printAreaKey: input.printAreaKey.trim(),
        displayName: input.displayName.trim(),
        surfaceKey: input.surfaceKey.trim(),
        physicalWidthMm: input.physicalWidthMm,
        physicalHeightMm: input.physicalHeightMm,
        normalizedBounds,
        safeZone: Prisma.JsonNull,
        bleedZone: Prisma.JsonNull,
        allowedLayerTypes: input.allowedLayerTypes,
        maxArtworkWidthMm: null,
        maxArtworkHeightMm: null,
        outputRequirements: Prisma.JsonNull,
        sortOrder: input.sortOrder,
      },
    });
  });
}

export async function updateCustomizationPrintArea(principal: AdminPrincipal, input: UpdatePrintAreaInput & Readonly<{ bounds?: unknown }>) {
  return prisma.$transaction(async (tx) => {
    await assertTemplateMutable(tx, input.templateId);
    const current = await tx.customizationPrintArea.findFirst({ where: { id: input.printAreaId, templateId: input.templateId }, select: { id: true } });
    if (!current) throw new AdminAuthError("NOT_FOUND", "Print area was not found.", 404);
    const normalizedBounds = input.normalizedBounds as Prisma.InputJsonValue;
    return tx.customizationPrintArea.update({
      where: { id: current.id },
      data: {
        printAreaKey: input.printAreaKey.trim(),
        displayName: input.displayName.trim(),
        surfaceKey: input.surfaceKey.trim(),
        physicalWidthMm: input.physicalWidthMm,
        physicalHeightMm: input.physicalHeightMm,
        normalizedBounds,
        allowedLayerTypes: input.allowedLayerTypes,
        sortOrder: input.sortOrder,
      },
    });
  });
}

export async function updateCustomizationTemplateMockups(principal: AdminPrincipal, input: UpdateTemplateMockupsInput) {
  return prisma.$transaction(async (tx) => {
    await assertTemplateMutable(tx, input.templateId);
    const current = await tx.productCustomizationTemplate.findUnique({
      where: { id: input.templateId },
      select: { id: true, customerMockups: true, version: true, defaultForProducts: { select: { id: true }, take: 1 }, overrideForVariants: { select: { id: true }, take: 1 }, designs: { select: { id: true }, take: 1 } },
    });
    if (!current) throw new AdminAuthError("NOT_FOUND", "Customization Template was not found.", 404);
    if (current.defaultForProducts.length || current.overrideForVariants.length || current.designs.length) throw new AdminAuthError("CONFLICT", "Referenced template versions are immutable.", 409);
    const nextMockups = input.customerMockups === null || input.customerMockups === undefined ? Prisma.JsonNull : (input.customerMockups as Prisma.InputJsonValue);
    const updated = await tx.productCustomizationTemplate.update({
      where: { id: input.templateId },
      data: { customerMockups: nextMockups, version: { increment: 1 } },
      select: { id: true, templateKey: true, version: true, customerMockups: true },
    });
    await recordAuditEvent(tx as never, principal, {
      action: "customization.template_mockups_updated",
      resourceType: "ProductCustomizationTemplate",
      resourceId: updated.id,
      metadata: {
        templateId: updated.id,
        templateKey: updated.templateKey,
        previousVersion: current.version,
        newVersion: updated.version,
      },
    });
    return updated;
  });
}
