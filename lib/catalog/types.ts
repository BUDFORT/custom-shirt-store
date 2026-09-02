export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
export type CatalogImageRole = "CARD" | "GALLERY" | "FRONT" | "BACK" | "DETAIL";
export type CatalogImage = { id: string; url: string; altText: string; role: CatalogImageRole; position: number; productVariantId: string | null };
export type CatalogCategory = { id: string; name: string; slug: string; productCount: number };
export type CatalogColorOption = { name: string; hex: string; available: boolean };
export type CatalogSizeOption = { name: string };
export type CatalogVariant = { id: string; sku: string; color: string; colorHex: string; size: string; priceCents: number; inventoryQuantity: number; lowStockThreshold: number; stockStatus: StockStatus; purchasable: boolean; images: CatalogImage[] };
export type CatalogProductCard = { id: string; slug: string; name: string; description: string; category: Omit<CatalogCategory, "productCount">; priceCents: number; priceVaries: boolean; stockStatus: StockStatus; image: CatalogImage | null; art: string; accent: string };
export type CatalogProductDetail = { id: string; slug: string; name: string; description: string; fit: string; details: string[]; category: Omit<CatalogCategory, "productCount">; customizationEligible: boolean; purchaseMode:"READY_TO_SHIP"|"CUSTOMIZE"; priceCents: number; priceVaries: boolean; art: string; accent: string; images: CatalogImage[]; variants: CatalogVariant[]; colors: CatalogColorOption[]; sizes: CatalogSizeOption[] };
export type CatalogRepository = { listProducts(input?: { categorySlug?: string }): Promise<CatalogProductCard[]>; getProductBySlug(slug: string): Promise<CatalogProductDetail | null>; listCategories(): Promise<CatalogCategory[]>; listProductSlugs(): Promise<string[]> };
export function formatCatalogPrice(priceCents: number) { return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(priceCents / 100); }
