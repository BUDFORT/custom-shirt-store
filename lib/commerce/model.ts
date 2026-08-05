/** Provider-neutral records for the future authoritative commerce store. */
export type ISODateTime = string;
export type CurrencyCode = "USD";
export type Money = Readonly<{ amount: number; currency: CurrencyCode }>;
export type ExternalReference = Readonly<{ provider: string; reference: string }>;

export type ProductId = string;
export type VariantId = string;
export type InventoryId = string;
export type CustomerId = string;
export type CartId = string;
export type OrderId = string;
export type PaymentId = string;
export type ShipmentId = string;
export type RefundId = string;
export type CustomizationId = string;

export type ProductStatus = "draft" | "active" | "archived";
export type ProductRecord = Readonly<{
  id: ProductId; slug: string; name: string; description: string; status: ProductStatus;
  category: string; customizationEligible: boolean; createdAt: ISODateTime; updatedAt: ISODateTime;
}>;

export type VariantStatus = "draft" | "active" | "discontinued";
export type ProductVariantRecord = Readonly<{
  id: VariantId; productId: ProductId; sku: string; color: string; size: string;
  price: Money; compareAtPrice: Money | null; status: VariantStatus;
  imageKeys: readonly string[]; createdAt: ISODateTime; updatedAt: ISODateTime;
}>;

export type InventoryRecord = Readonly<{
  id: InventoryId; variantId: VariantId; onHand: number; reserved: number;
  allowBackorder: boolean; version: number; updatedAt: ISODateTime;
}>;
export type InventoryMovementReason = "receipt" | "reservation" | "release" | "sale" | "return" | "adjustment";
export type InventoryMovementRecord = Readonly<{
  id: string; inventoryId: InventoryId; deltaOnHand: number; deltaReserved: number;
  reason: InventoryMovementReason; reference: string | null; createdAt: ISODateTime;
}>;

export type CustomerRecord = Readonly<{
  id: CustomerId; email: string; firstName: string | null; lastName: string | null;
  accountReference: ExternalReference | null; createdAt: ISODateTime; updatedAt: ISODateTime;
}>;
export type AddressSnapshot = Readonly<{
  recipient: string; line1: string; line2: string | null; city: string;
  region: string; postalCode: string; countryCode: string;
}>;

export type CustomizationStatus = "draft" | "ready" | "locked";
export type CustomizationRecord = Readonly<{
  id: CustomizationId; productId: ProductId; variantId: VariantId; status: CustomizationStatus;
  frontDesignKey: string | null; backDesignKey: string | null; previewImageKey: string | null;
  configurationVersion: number; createdAt: ISODateTime; updatedAt: ISODateTime;
}>;

export type PersistentCartStatus = "active" | "converted" | "expired";
export type PersistentCartItemRecord = Readonly<{
  id: string; cartId: CartId; variantId: VariantId; customizationId: CustomizationId | null;
  quantity: number; unitPriceSnapshot: Money; createdAt: ISODateTime; updatedAt: ISODateTime;
}>;
export type PersistentCartRecord = Readonly<{
  id: CartId; customerId: CustomerId | null; anonymousTokenHash: string | null;
  status: PersistentCartStatus; currency: CurrencyCode; expiresAt: ISODateTime;
  createdAt: ISODateTime; updatedAt: ISODateTime;
}>;

export type OrderStatus = "pending" | "confirmed" | "processing" | "fulfilled" | "cancelled" | "refunded";
export type PaymentStatus = "unpaid" | "authorized" | "paid" | "partially_refunded" | "refunded" | "failed";
export type FulfillmentStatus = "unfulfilled" | "processing" | "partially_fulfilled" | "fulfilled" | "returned";
export type OrderItemRecord = Readonly<{
  id: string; orderId: OrderId; productId: ProductId; variantId: VariantId;
  customizationId: CustomizationId | null; skuSnapshot: string; productNameSnapshot: string;
  variantDescriptionSnapshot: string; quantity: number; unitPrice: Money; lineSubtotal: Money;
}>;
export type OrderRecord = Readonly<{
  id: OrderId; orderNumber: string; customerId: CustomerId | null; email: string;
  status: OrderStatus; paymentStatus: PaymentStatus; fulfillmentStatus: FulfillmentStatus;
  currency: CurrencyCode; subtotal: Money; discountTotal: Money; shippingTotal: Money;
  taxTotal: Money; grandTotal: Money; shippingAddress: AddressSnapshot;
  billingAddress: AddressSnapshot | null; placedAt: ISODateTime | null;
  createdAt: ISODateTime; updatedAt: ISODateTime;
}>;

export type PaymentAttemptStatus = "created" | "requires_action" | "authorized" | "captured" | "failed" | "cancelled";
export type PaymentAttemptRecord = Readonly<{
  id: PaymentId; orderId: OrderId; status: PaymentAttemptStatus; amount: Money;
  idempotencyKey: string; externalReference: ExternalReference | null;
  failureCode: string | null; createdAt: ISODateTime; updatedAt: ISODateTime;
}>;
export type ShipmentStatus = "pending" | "label_created" | "shipped" | "delivered" | "returned";
export type ShipmentRecord = Readonly<{
  id: ShipmentId; orderId: OrderId; status: ShipmentStatus; carrier: string | null;
  service: string | null; trackingNumber: string | null; externalReference: ExternalReference | null;
  shippedAt: ISODateTime | null; deliveredAt: ISODateTime | null; createdAt: ISODateTime; updatedAt: ISODateTime;
}>;
export type RefundStatus = "pending" | "succeeded" | "failed";
export type RefundRecord = Readonly<{
  id: RefundId; orderId: OrderId; paymentId: PaymentId; status: RefundStatus;
  amount: Money; reason: string; externalReference: ExternalReference | null; createdAt: ISODateTime; updatedAt: ISODateTime;
}>;
