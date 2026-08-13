import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, ProductStatus, ProductShippingClass, ProductTaxClass, VariantStatus } from "../lib/generated/prisma/client";
import { products } from "../lib/products.ts";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required to seed the database.");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const code = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 12);

async function main() {
  for (const demo of products) {
    const categorySlug = code(demo.category).toLowerCase();
    const category = await prisma.category.upsert({ where: { slug: categorySlug }, update: { name: demo.category }, create: { slug: categorySlug, name: demo.category } });
    const product = await prisma.product.upsert({
      where: { slug: demo.slug },
      update: { categoryId: category.id, name: demo.name, description: demo.description, fit: demo.fit, details: demo.details, art: demo.art, accent: demo.accent, status: ProductStatus.ACTIVE, customizationEligible: true, shippingClass: ProductShippingClass.APPAREL, taxClass: ProductTaxClass.APPAREL, productFamily: "APPAREL" },
      create: { categoryId: category.id, slug: demo.slug, name: demo.name, description: demo.description, fit: demo.fit, details: demo.details, art: demo.art, accent: demo.accent, status: ProductStatus.ACTIVE, customizationEligible: true, shippingClass: ProductShippingClass.APPAREL, taxClass: ProductTaxClass.APPAREL, productFamily: "APPAREL" },
    });
    for (const color of demo.colors) for (const size of demo.sizes) {
      const sku = `TF-${code(demo.slug).slice(0, 10)}-${code(color.name)}-${code(size)}`;
      const variant = await prisma.productVariant.upsert({
        where: { sku }, update: { productId: product.id, size, color: color.name, colorHex: color.hex, priceCents: demo.price * 100, status: VariantStatus.ACTIVE },
        create: { productId: product.id, sku, size, color: color.name, colorHex: color.hex, priceCents: demo.price * 100, status: VariantStatus.ACTIVE },
      });
      await prisma.inventory.upsert({ where: { productVariantId: variant.id }, update: {}, create: { productVariantId: variant.id, quantity: 12, lowStockThreshold: 3 } });
    }
  }
  console.log(`Seeded ${products.length} demo products and their color/size variants.`);
  console.log("Catalog image rows were intentionally not seeded; CSS product visuals remain the fallback.");
}

main().finally(() => prisma.$disconnect());
