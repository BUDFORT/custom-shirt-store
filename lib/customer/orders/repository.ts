import "server-only";
import type { FulfillmentStatus, OrderStatus, Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { prisma } from "../../prisma.ts";
import type { CustomerFulfillmentStatus, CustomerOrderHistoryDto, CustomerOrderStatus } from "./types.ts";
import { DURABLE_ORDER_PAYMENT_STATUSES, durableOrderPaymentRecordWhere } from "../../orders/durable-order.ts";

export const HISTORY_LIMIT = 50;
export const DURABLE_PAYMENT_RECORD_STATUSES = DURABLE_ORDER_PAYMENT_STATUSES;
export const orderHistorySelect = {
  id: true, orderNumber: true, createdAt: true, status: true, fulfillmentStatus: true, currency: true,
  subtotalCents: true, discountCents: true, shippingCents: true, taxCents: true, totalCents: true,
  items: { select: { id: true, skuSnapshot: true, productNameSnapshot: true, variantDescriptionSnapshot: true, unitPriceCents: true, quantity: true, lineTotalCents: true }, orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }] },
} satisfies Prisma.OrderSelect;
type CustomerOrderHistoryRecord = Prisma.OrderGetPayload<{ select: typeof orderHistorySelect }>;

const orderStatusLabels: Record<OrderStatus, CustomerOrderStatus> = { PAID: "Paid", CONFIRMED: "Confirmed", PROCESSING: "Processing", FULFILLED: "Fulfilled", CANCELLED: "Cancelled", REFUNDED: "Refunded", PENDING: "Processing" };
const fulfillmentStatusLabels: Record<FulfillmentStatus, CustomerFulfillmentStatus> = { UNFULFILLED: "Unfulfilled", IN_PRODUCTION: "In production", READY_TO_SHIP: "Ready to ship", SHIPPED: "Shipped", COMPLETED: "Completed", CANCELLED: "Cancelled" };
function projectOrder(row: CustomerOrderHistoryRecord): CustomerOrderHistoryDto {
  return Object.freeze({ id: row.id, orderNumber: row.orderNumber, createdAt: row.createdAt.toISOString(), status: orderStatusLabels[row.status], fulfillmentStatus: fulfillmentStatusLabels[row.fulfillmentStatus], currency: row.currency,
    totals: Object.freeze({ subtotalCents: row.subtotalCents, discountCents: row.discountCents, shippingCents: row.shippingCents, taxCents: row.taxCents, totalCents: row.totalCents }),
    items: row.items.map((item) => Object.freeze({ id: item.id, sku: item.skuSnapshot, productName: item.productNameSnapshot, variantDescription: item.variantDescriptionSnapshot, unitPriceCents: item.unitPriceCents, quantity: item.quantity, lineTotalCents: item.lineTotalCents })), });
}

export function createCustomerOrderHistoryRepository(database: Pick<PrismaClient, "order">) {
  return { async list(customerId: string): Promise<ReadonlyArray<CustomerOrderHistoryDto>> {
    const rows = await database.order.findMany({ where: { customerId, paymentRecord: durableOrderPaymentRecordWhere() }, select: orderHistorySelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: HISTORY_LIMIT });
    return Object.freeze(rows.map(projectOrder));
  } };
}
export const customerOrderHistoryRepository = createCustomerOrderHistoryRepository(prisma);
