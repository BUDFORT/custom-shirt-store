import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { ProductStatus, VariantStatus } from "@/lib/generated/prisma/enums";
import { products as demoProducts, type Product } from "@/lib/products";

type DatabaseProduct = Awaited<ReturnType<typeof queryProducts>>[number];
function queryProducts() {
  return prisma.product.findMany({ where: { status: ProductStatus.ACTIVE }, include: { category: true, variants: { where: { status: VariantStatus.ACTIVE }, include: { inventory: true }, orderBy: { sku: "asc" } } }, orderBy: { createdAt: "asc" } });
}
function toStorefrontProduct(record: DatabaseProduct): Product {
  const colors = [...new Map(record.variants.map((variant) => [variant.color, { name: variant.color, hex: variant.colorHex }])).values()];
  const sizes = [...new Set(record.variants.map((variant) => variant.size))];
  const priceCents = Math.min(...record.variants.map((variant) => variant.priceCents));
  return { slug: record.slug, name: record.name, price: Number.isFinite(priceCents) ? priceCents / 100 : 0, category: record.category.name, description: record.description, fit: record.fit, details: record.details, colors, sizes, art: record.art, accent: record.accent };
}
export const getProducts = cache(async (): Promise<Product[]> => {
  try { const records = await queryProducts(); return records.length ? records.map(toStorefrontProduct) : demoProducts; }
  catch (error) { console.warn("Catalog database unavailable; using demo fallback.", error instanceof Error ? error.message : error); return demoProducts; }
});
export const getProductBySlug = cache(async (slug: string): Promise<Product | undefined> => (await getProducts()).find((product) => product.slug === slug));
