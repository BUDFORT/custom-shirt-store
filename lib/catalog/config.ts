export type CatalogSource = "prisma" | "static";
export function getCatalogSource(value = process.env.CATALOG_SOURCE): CatalogSource { if (value === undefined || value === "" || value === "prisma") return "prisma"; if (value === "static") return "static"; throw new Error('CATALOG_SOURCE must be either "prisma" or "static".'); }
