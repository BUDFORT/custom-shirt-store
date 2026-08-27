export type ConfirmationOrder = {
  orderNumber: string;
  createdAt: string;
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  shippingServiceName: string | null;
  shippingDestinationRegion: string | null;
  shippingDestinationCountryCode: string | null;
  customerId: string | null;
  shippingAddress: {
    city: string;
    region: string;
    postalCode: string;
    countryCode: string;
  };
  items: Array<{
    productVariantId: string;
    productNameSnapshot: string;
    variantDescriptionSnapshot: string;
    quantity: number;
    lineTotalCents: number;
    designId: string | null;
  }>;
};

export type PurchasedCartIdentity = {
  cartId: string;
  cartRevision: number;
  lines: Array<{
    lineId: string;
    quantity: number;
  }>;
};

export type ConfirmationResult =
  | { status: "PROCESSING" }
  | { status: "FAILED" }
  | { status: "PAYMENT_NOT_CONFIRMED" }
  | { status: "ORDER_REQUIRES_REVIEW" }
  | { status: "RETRYABLE_ERROR" }
  | { status: "INVALID_SESSION" }
  | { status: "PAID_ORDER_READY"; order: ConfirmationOrder }
  | { status: "ORDER_CONFIRMED"; order: ConfirmationOrder; purchasedCart: PurchasedCartIdentity | null };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isString = (value: unknown): value is string => typeof value === "string";
const isNullableString = (value: unknown): value is string | null => value === null || isString(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const isConfirmationOrder = (value: unknown): value is ConfirmationOrder => {
  if (!isRecord(value) || !isString(value.orderNumber) || !isString(value.createdAt) || !isString(value.currency)) return false;
  if (![value.subtotalCents, value.shippingCents, value.taxCents, value.totalCents].every(isNumber)) return false;
  if (!isNullableString(value.shippingServiceName) || !isNullableString(value.shippingDestinationRegion) || !isNullableString(value.shippingDestinationCountryCode) || !isNullableString(value.customerId)) return false;
  if (!isRecord(value.shippingAddress) || !isString(value.shippingAddress.city) || !isString(value.shippingAddress.region) || !isString(value.shippingAddress.postalCode) || !isString(value.shippingAddress.countryCode)) return false;
  return Array.isArray(value.items) && value.items.every((item) => isRecord(item) && isString(item.productVariantId) && isString(item.productNameSnapshot) && isString(item.variantDescriptionSnapshot) && isNumber(item.quantity) && isNumber(item.lineTotalCents) && isNullableString(item.designId));
};

const isPurchasedCartIdentity = (value: unknown): value is PurchasedCartIdentity =>
  isRecord(value) &&
  isString(value.cartId) &&
  isNumber(value.cartRevision) &&
  Array.isArray(value.lines) &&
  value.lines.every((line) => isRecord(line) && isString(line.lineId) && isNumber(line.quantity));

export function parseConfirmationResult(value: unknown): ConfirmationResult {
  if (!isRecord(value) || !["PROCESSING", "FAILED", "PAYMENT_NOT_CONFIRMED", "ORDER_REQUIRES_REVIEW", "RETRYABLE_ERROR", "INVALID_SESSION", "PAID_ORDER_READY", "ORDER_CONFIRMED"].includes(String(value.status))) {
    throw new Error("Invalid checkout confirmation status response.");
  }
  if (value.status === "PAID_ORDER_READY" && !isConfirmationOrder(value.order)) {
    throw new Error("PAID_ORDER_READY response is missing a valid order.");
  }
  if (value.status === "ORDER_CONFIRMED" && (!isConfirmationOrder(value.order) || (value.purchasedCart !== null && !isPurchasedCartIdentity(value.purchasedCart)))) {
    throw new Error("ORDER_CONFIRMED response is missing valid confirmation data.");
  }
  return value as ConfirmationResult;
}
