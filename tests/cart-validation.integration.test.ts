import test from "node:test";
import assert from "node:assert/strict";
import { isolatedTestDatabaseUrl, createTestPrisma } from "./helpers/test-database.ts";
import { createCartValidationService } from "../lib/cart-validation/engine.ts";
import type { CartValidationRepository } from "../lib/cart-validation/repository.ts";

const testUrl = isolatedTestDatabaseUrl();

test("Prisma validation uses an isolated migrated database", { skip: !testUrl }, async () => {
  const prisma = createTestPrisma(testUrl!);
  const key = `cart-test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const categoryId = `${key}-category`;
  const productId = `${key}-product`;
  const variantId = `${key}-variant`;
  try {
    await prisma.category.create({ data: { id: categoryId, name: key, slug: key } });
    await prisma.product.create({ data: { id: productId, categoryId, slug: key, name: "Integration Tee", description: "Fixture", fit: "Fixture", details: [], art: "TEST", accent: "#111", status: "ACTIVE" } });
    await prisma.productVariant.create({ data: { id: variantId, productId, sku: key, size: "M", color: "Ink", colorHex: "#111", priceCents: 6100, status: "ACTIVE", inventory: { create: { quantity: 3, lowStockThreshold: 1 } } } });
    const select = {
      id: true, sku: true, color: true, colorHex: true, size: true, priceCents: true, status: true,
      inventory: { select: { quantity: true, lowStockThreshold: true } },
      images: { select: { url: true, altText: true }, orderBy: { position: "asc" as const }, take: 1 },
      product: { select: { id: true, slug: true, name: true, status: true, art: true, accent: true, category: { select: { name: true } }, images: { where: { role: "CARD" as const }, select: { url: true, altText: true }, orderBy: { position: "asc" as const }, take: 1 } } },
    } as const;
    const repository: CartValidationRepository = {
      findVariantById: (id) => prisma.productVariant.findUnique({ where: { id }, select }),
      findVariantsByIds: (ids) => prisma.productVariant.findMany({ where: { id: { in: ids } }, select }),
      findLegacyVariants: (inputs) => prisma.productVariant.findMany({ where: { OR: inputs.map((input) => ({ product: { slug: input.productSlug }, color: input.color, size: input.size })) }, select }),
    };
    const result = await createCartValidationService(repository).validateAdd({ product: { id: productId, slug: key }, variantId, color: "Ink", size: "M", requestedQuantity: 2, currentCartQuantity: 0 });
    assert.equal(result.item.unitPriceCents, 6100);
    assert.equal(result.item.maximumQuantity, 3);
  } finally {
    await prisma.inventory.deleteMany({ where: { productVariantId: variantId } });
    await prisma.productVariant.deleteMany({ where: { id: variantId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.$disconnect();
  }
});
