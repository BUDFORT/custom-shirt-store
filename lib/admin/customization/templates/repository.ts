import "server-only";
import { prisma } from "@/lib/prisma";
import type { AdminTemplateDetailDto, AdminTemplateListDto } from "./types.ts";
const n = (value: unknown) =>
  typeof value === "number"
    ? value
    : typeof value === "object" &&
        value !== null &&
        "toNumber" in value &&
        typeof value.toNumber === "function"
      ? value.toNumber()
      : 0;
const listSelect = {
  id: true,
  templateKey: true,
  version: true,
  displayName: true,
  productFamily: true,
  orientation: true,
  physicalWidthMm: true,
  physicalHeightMm: true,
  _count: {
    select: {
      printAreas: true,
      defaultForProducts: true,
      overrideForVariants: true,
      designs: true,
    },
  },
} as const;
export const adminCustomizationTemplateRepository = {
  async list(): Promise<AdminTemplateListDto[]> {
    const rows = await prisma.productCustomizationTemplate.findMany({
      select: listSelect,
      orderBy: [{ templateKey: "asc" }, { version: "desc" }],
      take: 100,
    });
    return rows.map((row) => ({
      id: row.id,
      templateKey: row.templateKey,
      version: row.version,
      displayName: row.displayName,
      productFamily: row.productFamily,
      orientation: row.orientation,
      physicalWidthMm: n(row.physicalWidthMm),
      physicalHeightMm: n(row.physicalHeightMm),
      printAreaCount: row._count.printAreas,
      productCount: row._count.defaultForProducts,
      variantOverrideCount: row._count.overrideForVariants,
    }));
  },
  async detail(id: string): Promise<AdminTemplateDetailDto | null> {
    const row = await prisma.productCustomizationTemplate.findUnique({
      where: { id },
      select: {
        ...listSelect,
        decorationMethod: true,
        outputMetadata: true,
        customerMockups: true,
        createdAt: true,
        printAreas: {
          select: {
            id: true,
            printAreaKey: true,
            displayName: true,
            surfaceKey: true,
            physicalWidthMm: true,
            physicalHeightMm: true,
            normalizedBounds: true,
            safeZone: true,
            bleedZone: true,
            allowedLayerTypes: true,
            outputRequirements: true,
          },
          orderBy: { sortOrder: "asc" },
        },
        defaultForProducts: {
          select: { id: true, name: true, slug: true },
          take: 100,
        },
        overrideForVariants: {
          select: {
            id: true,
            sku: true,
            color: true,
            size: true,
            product: { select: { name: true } },
          },
          take: 100,
        },
      },
    });
    if (!row) return null;
    return {
      id: row.id,
      templateKey: row.templateKey,
      version: row.version,
      displayName: row.displayName,
      productFamily: row.productFamily,
      orientation: row.orientation,
      physicalWidthMm: n(row.physicalWidthMm),
      physicalHeightMm: n(row.physicalHeightMm),
      printAreaCount: row._count.printAreas,
      productCount: row._count.defaultForProducts,
      variantOverrideCount: row._count.overrideForVariants,
      decorationMethod: row.decorationMethod,
      outputMetadata: row.outputMetadata,
      customerMockups: row.customerMockups,
      printAreas: row.printAreas.map((area) => ({
        id: area.id,
        key: area.printAreaKey,
        displayName: area.displayName,
        surfaceKey: area.surfaceKey,
        widthMm: n(area.physicalWidthMm),
        heightMm: n(area.physicalHeightMm),
        normalizedBounds: area.normalizedBounds,
        safeZone: area.safeZone,
        bleedZone: area.bleedZone,
        allowedLayerTypes: Array.isArray(area.allowedLayerTypes)
          ? area.allowedLayerTypes.filter(
              (x): x is string => typeof x === "string",
            )
          : [],
        outputRequirements: area.outputRequirements,
      })),
      products: row.defaultForProducts,
      variantOverrides: row.overrideForVariants.map((v) => ({
        id: v.id,
        sku: v.sku,
        productName: v.product.name,
        color: v.color ?? "",
        size: v.size ?? "",
      })),
      createdAt: row.createdAt.toISOString(),
      isEditable:
        row._count.defaultForProducts === 0 &&
        row._count.overrideForVariants === 0 &&
        row._count.designs === 0,
    };
  },
};
