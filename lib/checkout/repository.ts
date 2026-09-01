import "server-only";
import { prisma } from "../prisma.ts";
const checkoutVariantSelect = {
  id: true,
  sku: true,
  color: true,
  size: true,
  priceCents: true,
  status: true,
  inventory: { select: { quantity: true } },
  printAreas: {
    select: { customizationPrintArea: { select: { printAreaKey: true } } },
  },
  printAreaPrices: {
    select: {
      amountCents: true,
      active: true,
      customizationPrintArea: { select: { printAreaKey: true } },
    },
  },
  optionValues: { select: { canonicalValue: true, value: true, optionDefinition: { select: { key: true, label: true, valueType: true } } } },
  product: {
    select: {
      id: true,
      slug: true,
      name: true,
      status: true,
      shippingClass: true,
      taxClass: true,
      productFamily: true,
      productType: true,
      inventoryPolicy: true,
    },
  },
} as const;
export type CheckoutVariantRecord = {
  id: string;
  sku: string;
  color: string | null;
  size: string | null;
  priceCents: number;
  status: "DRAFT" | "ACTIVE" | "DISCONTINUED";
  inventory: { quantity: number } | null;
  printAreas?: Array<{ customizationPrintArea: { printAreaKey: string } }>;
  printAreaPrices?: Array<{ amountCents: number; active: boolean; customizationPrintArea: { printAreaKey: string } }>;
  optionValues?: Array<{ canonicalValue: string; value: unknown; optionDefinition: { key: string; label: string; valueType: string } }>;
  product: {
    id: string;
    slug: string;
    name: string;
    status: "DRAFT" | "ACTIVE" | "ARCHIVED";
    shippingClass?: "APPAREL" | "UNSUPPORTED";
    taxClass?:
      | "APPAREL"
      | "PRINTED_STICKER"
      | "PRINTED_PACKAGING"
      | "DTF_TRANSFER"
      | "UNSUPPORTED";
    inventoryPolicy?: "TRACKED" | "MADE_TO_ORDER" | "UNLIMITED";
    productFamily?: string;
    productType?: string;
  };
};
export type CheckoutRepository = {
  findVariantsByIds(ids: string[]): Promise<CheckoutVariantRecord[]>;
};
export const prismaCheckoutRepository: CheckoutRepository = {
  findVariantsByIds: (ids) =>
    prisma.productVariant.findMany({
      where: { id: { in: ids } },
      select: checkoutVariantSelect,
    }),
};
