/** Local-only checkout fixture. Never import this file from a production seed. */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { optionSignature } from "../lib/catalog-domain/foundation.ts";
import { requireApprovedNeonTarget } from "../lib/database/neon-target.ts";

const connectionString = requireApprovedNeonTarget(process.env.DATABASE_URL, "test", "Stripe checkout fixture");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

async function main() {
  const [category, template, method] = await Promise.all([
    prisma.category.upsert({ where: { slug: "packaging" }, update: { name: "Packaging" }, create: { slug: "packaging", name: "Packaging" } }),
    prisma.productCustomizationTemplate.findUniqueOrThrow({
      where: { templateKey_version: { templateKey: "mylar-5x8", version: 1 } },
      include: { printAreas: true },
    }),
    prisma.productionMethod.upsert({ where: { code: "PRINTED_PACKAGING" }, update: { name: "Printed packaging", active: true }, create: { code: "PRINTED_PACKAGING", name: "Printed packaging", active: true } }),
  ]);
  const product = await prisma.product.upsert({
    where: { slug: "test-only-stripe-mylar-smoke" },
    update: {
      categoryId: category.id,
      name: "TEST ONLY — Stripe Mylar Checkout Fixture",
      description: "Non-production local checkout fixture. Never promote.",
      fit: "",
      details: ["TEST ONLY"],
      art: "",
      accent: "",
      status: "ACTIVE",
      customizationEligible: true,
      shippingClass: "UNSUPPORTED",
      taxClass: "PRINTED_PACKAGING",
      productFamily: "PRINTED_PACKAGING",
      productType: "MYLAR_BAG",
      inventoryPolicy: "MADE_TO_ORDER",
      defaultCustomizationTemplateId: template.id,
    },
    create: {
      categoryId: category.id,
      slug: "test-only-stripe-mylar-smoke",
      name: "TEST ONLY — Stripe Mylar Checkout Fixture",
      description: "Non-production local checkout fixture. Never promote.",
      fit: "",
      details: ["TEST ONLY"],
      art: "",
      accent: "",
      status: "ACTIVE",
      customizationEligible: true,
      shippingClass: "UNSUPPORTED",
      taxClass: "PRINTED_PACKAGING",
      productFamily: "PRINTED_PACKAGING",
      productType: "MYLAR_BAG",
      inventoryPolicy: "MADE_TO_ORDER",
      defaultCustomizationTemplateId: template.id,
    },
  });
  await prisma.productProductionMethod.upsert({
    where: {
      productId_productionMethodId: {
        productId: product.id,
        productionMethodId: method.id,
      },
    },
    update: { isDefault: true },
    create: {
      productId: product.id,
      productionMethodId: method.id,
      isDefault: true,
    },
  });
  const fixtureOptions: Array<{
    key: string;
    label: string;
    valueType: "ENUM" | "INTEGER";
    allowedValues: string[] | number[];
  }> = [
    {
      key: "bag_size",
      label: "Bag Size",
      valueType: "ENUM",
      allowedValues: ["5x8"],
    },
    {
      key: "pack_count",
      label: "Pack Count",
      valueType: "INTEGER",
      allowedValues: [50],
    },
    {
      key: "print_coverage",
      label: "Print Coverage",
      valueType: "ENUM",
      allowedValues: ["FRONT_ONLY"],
    },
  ];
  const definitions = await Promise.all(
    fixtureOptions.map(
      async ({ key, label, valueType, allowedValues }, displayOrder) =>
        prisma.productOptionDefinition.upsert({
          where: { productId_key: { productId: product.id, key } },
          update: {
            label,
            valueType,
            required: true,
            displayOrder,
            allowedValues,
          },
          create: {
            productId: product.id,
            key,
            label,
            valueType,
            required: true,
            displayOrder,
            allowedValues,
          },
        }),
    ),
  );
  const byKey = new Map(
    definitions.map((definition) => [definition.key, definition]),
  );
  const values = [
    { key: "bag_size", canonicalValue: "5X8", value: "5x8" },
    { key: "pack_count", canonicalValue: "50", value: 50 },
    {
      key: "print_coverage",
      canonicalValue: "FRONT_ONLY",
      value: "FRONT_ONLY",
    },
  ];
  const variant = await prisma.productVariant.upsert({
    where: { sku: "TEST-ONLY-MYLAR-5X8-50-F" },
    update: {
      productId: product.id,
      status: "ACTIVE",
      priceCents: 2500,
      color: null,
      colorHex: null,
      size: null,
      optionSignature: optionSignature(values),
    },
    create: {
      productId: product.id,
      sku: "TEST-ONLY-MYLAR-5X8-50-F",
      status: "ACTIVE",
      priceCents: 2500,
      optionSignature: optionSignature(values),
    },
  });
  for (const value of values)
    await prisma.productVariantOptionValue.upsert({
      where: {
        productVariantId_optionDefinitionId: {
          productVariantId: variant.id,
          optionDefinitionId: byKey.get(value.key)!.id,
        },
      },
      update: { canonicalValue: value.canonicalValue, value: value.value },
      create: {
        productVariantId: variant.id,
        optionDefinitionId: byKey.get(value.key)!.id,
        canonicalValue: value.canonicalValue,
        value: value.value,
      },
    });
  const front = template.printAreas.find(
    (area) => area.printAreaKey === "mylar-front-5x8-v1",
  );
  if (!front) throw new Error("Mylar front print area is required.");
  await prisma.productVariantPrintArea.upsert({
    where: {
      productVariantId_customizationPrintAreaId: {
        productVariantId: variant.id,
        customizationPrintAreaId: front.id,
      },
    },
    update: {},
    create: {
      productVariantId: variant.id,
      customizationPrintAreaId: front.id,
    },
  });
  await prisma.productVariantPrintAreaPrice.upsert({
    where: {
      productVariantId_customizationPrintAreaId: {
        productVariantId: variant.id,
        customizationPrintAreaId: front.id,
      },
    },
    update: { amountCents: 0, currency: "USD", active: true },
    create: {
      productVariantId: variant.id,
      customizationPrintAreaId: front.id,
      amountCents: 0,
      currency: "USD",
      active: true,
    },
  });
  console.log(
    JSON.stringify({
      productId: product.id,
      variantId: variant.id,
      sku: variant.sku,
      testOnly: true,
      priceCents: variant.priceCents,
    }),
  );
}
main().finally(() => prisma.$disconnect());
