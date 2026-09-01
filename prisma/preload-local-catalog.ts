import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { optionSignature } from "../lib/catalog-domain/foundation.ts";
import { localCatalogProductionManifest as manifest } from "./local-catalog-preload-manifest.ts";
import { requireApprovedNeonTarget } from "../lib/database/neon-target.ts";

const connectionString = requireApprovedNeonTarget(process.env.DATABASE_URL, "development", "Catalog preload");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});
const methodByCode = new Map<string, string>();
const details = [
  "Local production-style preload; commercial activation remains pending.",
];
const presentation = {
  description:
    "Local production-style preload; commercial activation remains pending.",
  fit: "",
  details,
  art: "",
  accent: "",
};

async function main() {
  for (const [name, slug] of manifest.categories)
    await prisma.category.upsert({
      where: { slug },
      update: { name },
      create: { name, slug },
    });
  for (const [code, name, description] of manifest.methods) {
    const method = await prisma.productionMethod.upsert({
      where: { code },
      update: { name, description, active: true },
      create: { code, name, description, active: true },
    });
    methodByCode.set(code, method.id);
  }
  const templates = new Map(
    (
      await prisma.productCustomizationTemplate.findMany({
        where: {
          OR: [
            { templateKey: "mylar-5x8" },
            { templateKey: "apparel-standard" },
          ],
        },
        select: {
          id: true,
          templateKey: true,
          version: true,
          printAreas: { select: { id: true, printAreaKey: true } },
        },
      })
    ).map((row) => [row.templateKey, row]),
  );
  const productBySlug = new Map<string, { id: string }>();
  for (const item of manifest.products) {
    const category = await prisma.category.findUniqueOrThrow({
      where: { slug: item.category },
    });
    const templateKey = "template" in item ? item.template : undefined;
    const template = templateKey
      ? templates.get(templateKey)
      : item.family === "APPAREL"
        ? templates.get("apparel-standard")
        : undefined;
    const product = await prisma.product.upsert({
      where: { slug: item.slug },
      update: {
        categoryId: category.id,
        name: item.name,
        productFamily: item.family,
        productType: item.type,
        inventoryPolicy: "MADE_TO_ORDER",
        customizationEligible: Boolean(template),
        defaultCustomizationTemplateId: template?.id ?? null,
        status: "DRAFT",
        shippingClass: item.family === "APPAREL" ? "APPAREL" : "UNSUPPORTED",
        taxClass:
          item.family === "APPAREL"
            ? "APPAREL"
            : item.family === "PRINTED_PACKAGING"
              ? "PRINTED_PACKAGING"
              : item.family === "STICKER_DECAL"
                ? "PRINTED_STICKER"
                : item.family === "DTF_TRANSFER"
                  ? "DTF_TRANSFER"
                  : "UNSUPPORTED",
        ...presentation,
      },
      create: {
        categoryId: category.id,
        slug: item.slug,
        name: item.name,
        productFamily: item.family,
        productType: item.type,
        inventoryPolicy: "MADE_TO_ORDER",
        customizationEligible: Boolean(template),
        defaultCustomizationTemplateId: template?.id ?? null,
        status: "DRAFT",
        shippingClass: item.family === "APPAREL" ? "APPAREL" : "UNSUPPORTED",
        taxClass:
          item.family === "APPAREL"
            ? "APPAREL"
            : item.family === "PRINTED_PACKAGING"
              ? "PRINTED_PACKAGING"
              : item.family === "STICKER_DECAL"
                ? "PRINTED_STICKER"
                : item.family === "DTF_TRANSFER"
                  ? "DTF_TRANSFER"
                  : "UNSUPPORTED",
        ...presentation,
      },
    });
    productBySlug.set(item.slug, product);
    await prisma.productProductionMethod.upsert({
      where: {
        productId_productionMethodId: {
          productId: product.id,
          productionMethodId: methodByCode.get(item.method)!,
        },
      },
      update: { isDefault: true },
      create: {
        productId: product.id,
        productionMethodId: methodByCode.get(item.method)!,
        isDefault: true,
      },
    });
    for (const [key, label, valueType, allowedValues] of item.options)
      await prisma.productOptionDefinition.upsert({
        where: { productId_key: { productId: product.id, key } },
        update: {
          label,
          valueType,
          required: true,
          displayOrder: item.options.findIndex((value) => value[0] === key),
          allowedValues: allowedValues ?? undefined,
          active: true,
        },
        create: {
          productId: product.id,
          key,
          label,
          valueType,
          required: true,
          displayOrder: item.options.findIndex((value) => value[0] === key),
          ...(allowedValues ? { allowedValues } : {}),
          active: true,
        },
      });
  }
  const mylar = productBySlug.get("mylar-5-x-8")!;
  const defs = new Map(
    (
      await prisma.productOptionDefinition.findMany({
        where: { productId: mylar.id },
        select: { id: true, key: true },
      })
    ).map((row) => [row.key, row]),
  );
  const template = templates.get("mylar-5x8");
  if (!template) throw new Error("mylar-5x8@v1 template is required.");
  const areas = new Map(
    template.printAreas.map((area) => [area.printAreaKey, area]),
  );
  for (const [
    sku,
    priceCents,
    packCount,
    coverage,
    areaKeys,
  ] of manifest.mylarVariants) {
    const options = [
      { key: "bag_size", canonicalValue: "5X8", value: "5x8" },
      {
        key: "pack_count",
        canonicalValue: packCount,
        value: Number(packCount),
      },
      { key: "print_coverage", canonicalValue: coverage, value: coverage },
    ];
    const variant = await prisma.productVariant.upsert({
      where: { sku },
      update: {
        productId: mylar.id,
        priceCents,
        status: "DRAFT",
        color: null,
        colorHex: null,
        size: null,
        optionSignature: optionSignature(options),
      },
      create: {
        productId: mylar.id,
        sku,
        priceCents,
        status: "DRAFT",
        optionSignature: optionSignature(options),
      },
    });
    for (const value of options)
      await prisma.productVariantOptionValue.upsert({
        where: {
          productVariantId_optionDefinitionId: {
            productVariantId: variant.id,
            optionDefinitionId: defs.get(value.key)!.id,
          },
        },
        update: { canonicalValue: value.canonicalValue, value: value.value },
        create: {
          productVariantId: variant.id,
          optionDefinitionId: defs.get(value.key)!.id,
          canonicalValue: value.canonicalValue,
          value: value.value,
        },
      });
    for (const key of areaKeys) {
      const area = areas.get(key)!;
      await prisma.productVariantPrintArea.upsert({
        where: {
          productVariantId_customizationPrintAreaId: {
            productVariantId: variant.id,
            customizationPrintAreaId: area.id,
          },
        },
        update: {},
        create: {
          productVariantId: variant.id,
          customizationPrintAreaId: area.id,
        },
      });
      await prisma.productVariantPrintAreaPrice.upsert({
        where: {
          productVariantId_customizationPrintAreaId: {
            productVariantId: variant.id,
            customizationPrintAreaId: area.id,
          },
        },
        update: { amountCents: 0, currency: "USD", active: true },
        create: {
          productVariantId: variant.id,
          customizationPrintAreaId: area.id,
          amountCents: 0,
          currency: "USD",
          active: true,
        },
      });
    }
  }
  console.log(
    JSON.stringify({
      products: manifest.products.length,
      mylarVariants: manifest.mylarVariants.length,
      mode: "local-only",
      status: "DRAFT",
      inventory: "not seeded",
    }),
  );
}
main().finally(() => prisma.$disconnect());
