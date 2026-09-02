import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { FulfillmentStatus, OrderStatus, Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { prisma } from "../../prisma.ts";
import type { CustomerFulfillmentStatus, CustomerOrderDetailDto, CustomerOrderHistoryDto, CustomerOrderStatus } from "./types.ts";
import { DURABLE_ORDER_PAYMENT_STATUSES, durableOrderPaymentRecordWhere } from "../../orders/durable-order.ts";

export const HISTORY_LIMIT = 50;
export const DURABLE_PAYMENT_RECORD_STATUSES = DURABLE_ORDER_PAYMENT_STATUSES;
export const orderHistorySelect = {
  id: true, orderNumber: true, createdAt: true, status: true, fulfillmentStatus: true, currency: true,
  subtotalCents: true, discountCents: true, shippingCents: true, taxCents: true, totalCents: true,
  items: { select: { id: true, skuSnapshot: true, productNameSnapshot: true, variantDescriptionSnapshot: true, unitPriceCents: true, quantity: true, lineTotalCents: true }, orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }] },
} satisfies Prisma.OrderSelect;
type CustomerOrderHistoryRecord = Prisma.OrderGetPayload<{ select: typeof orderHistorySelect }>;
export const orderDetailSelect = {
  ...orderHistorySelect,
  shippingServiceName: true,
  shippingAddress: { select: { recipient: true, line1: true, line2: true, city: true, region: true, postalCode: true, countryCode: true } },
  shipments: { select: { carrier: true, trackingNumber: true, trackingUrl: true, shippedAt: true }, orderBy: [{ shippedAt: "asc" as const }, { id: "asc" as const }] },
  fulfillmentEvents: { select: { toStatus: true, createdAt: true }, orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }] },
} satisfies Prisma.OrderSelect;
type CustomerOrderDetailRecord = Prisma.OrderGetPayload<{ select: typeof orderDetailSelect }>;

const orderStatusLabels: Record<OrderStatus, CustomerOrderStatus> = { PAID: "Paid", CONFIRMED: "Confirmed", PROCESSING: "Processing", FULFILLED: "Fulfilled", CANCELLED: "Cancelled", REFUNDED: "Refunded", PENDING: "Processing" };
const fulfillmentStatusLabels: Record<FulfillmentStatus, CustomerFulfillmentStatus> = { UNFULFILLED: "Order received", IN_PRODUCTION: "In production", READY_TO_SHIP: "Ready to ship", SHIPPED: "Shipped", COMPLETED: "Delivered", CANCELLED: "Cancelled" };
function projectOrder(row: CustomerOrderHistoryRecord): CustomerOrderHistoryDto {
  return Object.freeze({ id: row.id, orderNumber: row.orderNumber, createdAt: row.createdAt.toISOString(), status: orderStatusLabels[row.status], fulfillmentStatus: fulfillmentStatusLabels[row.fulfillmentStatus], currency: row.currency,
    totals: Object.freeze({ subtotalCents: row.subtotalCents, discountCents: row.discountCents, shippingCents: row.shippingCents, taxCents: row.taxCents, totalCents: row.totalCents }),
    items: row.items.map((item) => Object.freeze({ id: item.id, sku: item.skuSnapshot, productName: item.productNameSnapshot, variantDescription: item.variantDescriptionSnapshot, unitPriceCents: item.unitPriceCents, quantity: item.quantity, lineTotalCents: item.lineTotalCents })), });
}

const fulfillmentTimelineCopy: Record<FulfillmentStatus, Readonly<{ title: string; detail: string }>> = {
  UNFULFILLED: { title: "Order received", detail: "Your order is being prepared for production." },
  IN_PRODUCTION: { title: "In production", detail: "Your items are now being made." },
  READY_TO_SHIP: { title: "Ready to ship", detail: "Your order has finished production and is being prepared for shipment." },
  SHIPPED: { title: "Shipped", detail: "Your order is on its way." },
  COMPLETED: { title: "Delivered", detail: "Your order is complete." },
  CANCELLED: { title: "Cancelled", detail: "This order has been cancelled." },
};

function projectOrderDetail(row: CustomerOrderDetailRecord): CustomerOrderDetailDto {
  const history = projectOrder(row);
  const timeline = [
    Object.freeze({ kind: "PAYMENT_CONFIRMED" as const, occurredAt: row.createdAt.toISOString(), title: "Order confirmed", detail: "Payment was confirmed and your order was received." }),
    Object.freeze({ kind: "FULFILLMENT" as const, occurredAt: row.createdAt.toISOString(), title: "Order received", detail: "Your order is queued for production." }),
    ...row.fulfillmentEvents.map((event) => Object.freeze({ kind: "FULFILLMENT" as const, occurredAt: event.createdAt.toISOString(), ...fulfillmentTimelineCopy[event.toStatus] })),
  ].sort((left, right) => left.occurredAt.localeCompare(right.occurredAt));
  return Object.freeze({
    ...history,
    shipping: row.shippingAddress ? Object.freeze({ serviceName: row.shippingServiceName, ...row.shippingAddress }) : null,
    shipments: Object.freeze(row.shipments.map((shipment) => Object.freeze({ ...shipment, shippedAt: shipment.shippedAt.toISOString() }))),
    timeline: Object.freeze(timeline),
  });
}

export function createCustomerOrderHistoryRepository(database: Pick<PrismaClient, "order">) {
  return { async list(customerId: string): Promise<ReadonlyArray<CustomerOrderHistoryDto>> {
    const rows = await database.order.findMany({ where: { customerId, paymentRecord: durableOrderPaymentRecordWhere() }, select: orderHistorySelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: HISTORY_LIMIT });
    return Object.freeze(rows.map(projectOrder));
  }, async detail(orderId: string, customerId: string): Promise<CustomerOrderDetailDto | null> {
    const row = await database.order.findFirst({ where: { id: orderId, customerId, paymentRecord: durableOrderPaymentRecordWhere() }, select: orderDetailSelect });
    return row ? projectOrderDetail(row) : null;
  } };
}

export function createGuestOrderRepository(database: Pick<PrismaClient, "order">) {
  return {
    async detail(orderId: string, token: string, now = new Date()): Promise<CustomerOrderDetailDto | null> {
      const digest = createHash("sha256").update(token).digest("hex");
      const row = await database.order.findFirst({ where: { id: orderId, customerId: null, guestAccessExpiresAt: { gt: now }, paymentRecord: durableOrderPaymentRecordWhere() }, select: { ...orderDetailSelect, guestAccessTokenDigest: true } });
      if (!row?.guestAccessTokenDigest || row.guestAccessTokenDigest.length !== digest.length || !timingSafeEqual(Buffer.from(row.guestAccessTokenDigest), Buffer.from(digest))) return null;
      return projectOrderDetail(row);
    },
  };
}
export const customerOrderHistoryRepository = createCustomerOrderHistoryRepository(prisma);
export const guestOrderRepository = createGuestOrderRepository(prisma);
