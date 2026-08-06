import type { StockStatus } from "../catalog/types.ts";

export const MAX_CART_ITEMS = 50;
export const MAX_CART_REQUEST_BYTES = 32_768;
export const CART_REVALIDATE_AFTER_MS = 5 * 60 * 1000;

export type CartVisualDto = {
  imageUrl: string | null;
  imageAlt: string | null;
  art: string;
  accent: string;
};

export type ValidatedCartItemDto = {
  productId: string;
  productSlug: string;
  productName: string;
  categoryName: string;
  variantId: string;
  sku: string;
  color: string;
  colorHex: string;
  size: string;
  unitPriceCents: number;
  currency: "USD";
  quantity: number;
  stockStatus: StockStatus;
  maximumQuantity: number;
  visual: CartVisualDto;
  designId?: string;
};

export type ValidateAddRequest = {
  product: { id?: string; slug?: string };
  variantId: string;
  color: string;
  size: string;
  requestedQuantity: number;
  currentCartQuantity: number;
  currentVariantQuantity?: number;
  designId?: string;
};

export type ValidateAddResponse = { item: ValidatedCartItemDto };

export type RevalidateItemRequest =
  | { clientItemId: string; storageVersion: 2; variantId: string; designId?: string; quantity: number; previousUnitPriceCents: number }
  | { clientItemId: string; storageVersion: 1; productSlug: string; color: string; size: string; quantity: number };

export type RevalidateCartRequest = { items: RevalidateItemRequest[] };
export type RevalidationStatus = "VALID" | "PRICE_CHANGED" | "INSUFFICIENT_INVENTORY" | "PRODUCT_UNAVAILABLE" | "VARIANT_UNAVAILABLE" | "INVENTORY_UNAVAILABLE";
export type RevalidationResult = {
  clientItemId: string;
  status: RevalidationStatus;
  authoritativeItem: ValidatedCartItemDto | null;
  previousUnitPriceCents?: number;
  message?: string;
};
export type RevalidateCartResponse = { validatedAt: string; results: RevalidationResult[] };

export type CartValidationErrorCode = "INVALID_REQUEST" | "PRODUCT_UNAVAILABLE" | "VARIANT_UNAVAILABLE" | "SELECTION_MISMATCH" | "INVENTORY_UNAVAILABLE" | "INSUFFICIENT_INVENTORY" | "VALIDATION_UNAVAILABLE" | "VALIDATION_DISABLED" | "RATE_LIMITED";
export type CartValidationErrorDto = { error: { code: CartValidationErrorCode; message: string; maximumQuantity?: number } };
