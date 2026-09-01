export type CustomerOrderStatus = "Paid" | "Confirmed" | "Processing" | "Fulfilled" | "Cancelled" | "Refunded";
export type CustomerFulfillmentStatus = "Order received" | "In production" | "Ready to ship" | "Shipped" | "Delivered" | "Cancelled";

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

export type CustomerOrderTimelineEventDto = Readonly<{
  kind: "PAYMENT_CONFIRMED" | "FULFILLMENT";
  occurredAt: string;
  title: string;
  detail: string;
}>;

export type CustomerOrderDetailDto = CustomerOrderHistoryDto & Readonly<{
  shipping: Readonly<{
    serviceName: string | null;
    recipient: string;
    line1: string;
    line2: string | null;
    city: string;
    region: string;
    postalCode: string;
    countryCode: string;
  }> | null;
  shipments: ReadonlyArray<Readonly<{ carrier: string; trackingNumber: string; trackingUrl: string | null; shippedAt: string }>>;
  timeline: ReadonlyArray<CustomerOrderTimelineEventDto>;
}>;
