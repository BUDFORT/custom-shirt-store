export type CustomerOrderStatus = "Paid" | "Confirmed" | "Processing" | "Fulfilled" | "Cancelled" | "Refunded";
export type CustomerFulfillmentStatus = "Unfulfilled" | "In production" | "Ready to ship" | "Shipped" | "Completed" | "Cancelled";

export type CustomerOrderHistoryItemDto = Readonly<{
  id: string;
  sku: string;
  productName: string;
  variantDescription: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
}>;

export type CustomerOrderHistoryDto = Readonly<{
  id: string;
  orderNumber: string;
  createdAt: string;
  status: CustomerOrderStatus;
  fulfillmentStatus: CustomerFulfillmentStatus;
  currency: string;
  totals: Readonly<{ subtotalCents: number; discountCents: number; shippingCents: number; taxCents: number; totalCents: number }>;
  items: ReadonlyArray<CustomerOrderHistoryItemDto>;
}>;
