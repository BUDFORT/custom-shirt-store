/** Applies approved commercial facts to the local-only preload. Never run against Neon. */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { optionSignature } from "../lib/catalog-domain/foundation.ts";
import { requireApprovedNeonTarget } from "../lib/database/neon-target.ts";
const connectionString = requireApprovedNeonTarget(process.env.DATABASE_URL, "development", "Commercial catalog approval preload");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});
const variants = [
  [
    "heavyweight-core-tee",
    "HWT-WHITE-S",
    2499,
    [
      ["color", "WHITE", "White"],
      ["size", "S", "S"],
    ],
  ],
  [
    "heavyweight-core-tee",
    "HWT-WHITE-M",
    2499,
    [
      ["color", "WHITE", "White"],
      ["size", "M", "M"],
    ],
  ],
  [
    "heavyweight-core-tee",
    "HWT-WHITE-L",
    2499,
    [
      ["color", "WHITE", "White"],
      ["size", "L", "L"],
    ],
  ],
  [
    "heavyweight-core-tee",
    "HWT-WHITE-XL",
    2499,
    [
      ["color", "WHITE", "White"],
      ["size", "XL", "XL"],
    ],
  ],
  [
    "heavyweight-core-tee",
    "HWT-WHITE-XXL",
    2499,
    [
      ["color", "WHITE", "White"],
      ["size", "XXL", "XXL"],
    ],
  ],
  ["posters", "POSTER-18X24", 1999, [["dimensions", "18X24", "18x24"]]],
  ["posters", "POSTER-24X36", 2999, [["dimensions", "24X36", "24x36"]]],
  ["canvas-prints", "CANVAS-18X24", 4999, [["dimensions", "18X24", "18x24"]]],
  ["canvas-prints", "CANVAS-24X36", 6999, [["dimensions", "24X36", "24x36"]]],
  [
    "banners",
    "BANNER-24X36",
    2499,
    [
      ["width_in", "24", "24"],
      ["length_in", "36", "36"],
    ],
  ],
  [
    "banners",
    "BANNER-24X48",
    2999,
    [
      ["width_in", "24", "24"],
      ["length_in", "48", "48"],
    ],
  ],
  [
    "banners",
    "BANNER-24X60",
    3499,
    [
      ["width_in", "24", "24"],
      ["length_in", "60", "60"],
    ],
  ],
  [
    "banners",
    "BANNER-24X72",
    3999,
    [
      ["width_in", "24", "24"],
      ["length_in", "72", "72"],
    ],
  ],
  ["a3-dtf-gang-sheet", "DTF-A3", 1299, [["sheet_size", "A3", "A3"]]],
] as const;
async function main() {
  const t = await prisma.productCustomizationTemplate.upsert({
    where: {
      templateKey_version: { templateKey: "apparel-standard", version: 2 },
    },
    update: {
      displayName: "Standard apparel",
      physicalWidthMm: 254,
      physicalHeightMm: 304.8,
      orientation: "PORTRAIT",
      decorationMethod: "DTF",
      outputMetadata: {
        bleedStatus: "PENDING_WHERE_NOT_APPROVED",
        launchSurfaceSet: "left-chest-front-back",
      },
      customerMockups: { status: "PENDING_2D_COMPOSITOR" },
    },
    create: {
      templateKey: "apparel-standard",
      version: 2,
      productFamily: "APPAREL",
      displayName: "Standard apparel",
      physicalWidthMm: 254,
      physicalHeightMm: 304.8,
      orientation: "PORTRAIT",
      decorationMethod: "DTF",
      outputMetadata: {
        bleedStatus: "PENDING_WHERE_NOT_APPROVED",
        launchSurfaceSet: "left-chest-front-back",
      },
      customerMockups: { status: "PENDING_2D_COMPOSITOR" },
    },
  });
  for (const [key, name, w, h, sort] of [
    ["left-chest-v2", "Left Chest", 76.2, 76.2, 0],
    ["front-v2", "Front", 228.6, 254, 1],
    ["back-v2", "Back", 228.6, 254, 2],
  ] as const)
    await prisma.customizationPrintArea.upsert({
      where: {
        templateId_printAreaKey: { templateId: t.id, printAreaKey: key },
      },
      update: {
        displayName: name,
        surfaceKey: key,
        physicalWidthMm: w,
        physicalHeightMm: h,
        normalizedBounds: { x: 0, y: 0, width: 100, height: 100 },
        allowedLayerTypes: ["ARTWORK"],
        sortOrder: sort,
      },
      create: {
        templateId: t.id,
        printAreaKey: key,
        displayName: name,
        surfaceKey: key,
        physicalWidthMm: w,
        physicalHeightMm: h,
        normalizedBounds: { x: 0, y: 0, width: 100, height: 100 },
        allowedLayerTypes: ["ARTWORK"],
        sortOrder: sort,
      },
    });
  for (const [slug, sku, price, values] of variants) {
    const p = await prisma.product.findUniqueOrThrow({ where: { slug } });
    const defs = new Map(
      (
        await prisma.productOptionDefinition.findMany({
          where: { productId: p.id },
        })
      ).map((d) => [d.key, d]),
    );
    const opts = values.map(([key, canonicalValue, value]) => ({
      key,
      canonicalValue,
      value,
    }));
    const shirt = slug === "heavyweight-core-tee";
    const v = await prisma.productVariant.upsert({
      where: { sku },
      update: {
        productId: p.id,
        priceCents: price,
        status: "DRAFT",
        color: shirt ? "White" : null,
        size: shirt ? String(opts.find((x) => x.key === "size")!.value) : null,
        colorHex: null,
        optionSignature: optionSignature(opts),
      },
      create: {
        productId: p.id,
        sku,
        priceCents: price,
        status: "DRAFT",
        color: shirt ? "White" : null,
        size: shirt ? String(opts.find((x) => x.key === "size")!.value) : null,
        optionSignature: optionSignature(opts),
      },
    });
    for (const o of opts)
      await prisma.productVariantOptionValue.upsert({
        where: {
          productVariantId_optionDefinitionId: {
            productVariantId: v.id,
            optionDefinitionId: defs.get(o.key)!.id,
          },
        },
        update: { canonicalValue: o.canonicalValue, value: o.value },
        create: {
          productVariantId: v.id,
          optionDefinitionId: defs.get(o.key)!.id,
          canonicalValue: o.canonicalValue,
          value: o.value,
        },
      });
    if (shirt) {
      await prisma.product.update({
        where: { id: p.id },
        data: { defaultCustomizationTemplateId: t.id },
      });
      for (const [key, amount] of [
        ["left-chest-v2", 500],
        ["front-v2", 800],
        ["back-v2", 800],
      ] as const) {
        const a = await prisma.customizationPrintArea.findUniqueOrThrow({
          where: {
            templateId_printAreaKey: { templateId: t.id, printAreaKey: key },
          },
        });
        await prisma.productVariantPrintArea.upsert({
          where: {
            productVariantId_customizationPrintAreaId: {
              productVariantId: v.id,
              customizationPrintAreaId: a.id,
            },
          },
          update: {},
          create: { productVariantId: v.id, customizationPrintAreaId: a.id },
        });
        await prisma.productVariantPrintAreaPrice.upsert({
          where: {
            productVariantId_customizationPrintAreaId: {
              productVariantId: v.id,
              customizationPrintAreaId: a.id,
            },
          },
          update: { amountCents: amount, currency: "USD", active: true },
          create: {
            productVariantId: v.id,
            customizationPrintAreaId: a.id,
            amountCents: amount,
            currency: "USD",
            active: true,
          },
        });
      }
    }
  }
  console.log(
    JSON.stringify({
      apparelTemplate: "apparel-standard@v2",
      commercialVariants: variants.length,
      status: "DRAFT",
    }),
  );
}
main().finally(() => prisma.$disconnect());
