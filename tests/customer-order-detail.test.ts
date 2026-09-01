import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.DATABASE_URL ??= "postgresql://user:password@localhost:5432/customer_order_detail_test";
const { createCustomerOrderHistoryRepository } = await import("../lib/customer/orders/repository.ts");

const makeRow = (customerId: string, paymentStatus = "ORDER_CREATED") => ({
  id: "cm1234567890", orderNumber: "TF-DETAIL", customerId, createdAt: new Date("2026-08-27T12:00:00Z"), status: "PAID", fulfillmentStatus: "SHIPPED", currency: "USD", subtotalCents: 1200, discountCents: 0, shippingCents: 500, taxCents: 0, totalCents: 1700,
  items: [{ id: "item-1", skuSnapshot: "SHIRT-BLACK-M", productNameSnapshot: "Historical shirt", variantDescriptionSnapshot: "Black / M", unitPriceCents: 1200, quantity: 1, lineTotalCents: 1200 }],
  shippingServiceName: "Ground", shippingAddress: { recipient: "Ada Buyer", line1: "123 Test Street", line2: null, city: "Brooklyn", region: "NY", postalCode: "11201", countryCode: "US" }, paymentRecord: { status: paymentStatus },
  shipments: [{ carrier: "UPS", trackingNumber: "1Z999AA10123456784", trackingUrl: "https://www.ups.com/track", shippedAt: new Date("2026-08-29T12:00:00Z") }],
  fulfillmentEvents: [{ toStatus: "IN_PRODUCTION", createdAt: new Date("2026-08-28T12:00:00Z") }, { toStatus: "SHIPPED", createdAt: new Date("2026-08-29T12:00:00Z") }],
});

function database(rows: ReturnType<typeof makeRow>[]) {
  let args: unknown;
  return { database: { order: { findFirst: async (input: unknown) => { args = input; const query = input as { where: { id: string; customerId: string; paymentRecord: { is: { status: { in: string[] } } } } }; return rows.find((row) => row.id === query.where.id && row.customerId === query.where.customerId && query.where.paymentRecord.is.status.in.includes(row.paymentRecord.status)) ?? null; } } }, args: () => args as { where: Record<string, unknown>; select: Record<string, unknown> } };
}

test("customer order detail is scoped to the authenticated customer and durable payment", async () => {
  const own = makeRow("customer-1"); const { database: db, args } = database([own, { ...makeRow("customer-2"), id: "cm0987654321" }]);
  const detail = await createCustomerOrderHistoryRepository(db as never).detail(own.id, "customer-1");
  assert.equal(detail?.id, own.id); assert.equal(args().where.customerId, "customer-1"); assert.deepEqual(args().where.paymentRecord, { is: { status: { in: ["ORDER_CREATED", "REFUND_REQUIRED", "REFUNDED"] } } });
  assert.equal(await createCustomerOrderHistoryRepository(db as never).detail("cm0987654321", "customer-1"), null);
});

test("detail projects a customer-safe chronological fulfillment timeline", async () => {
  const own = makeRow("customer-1"); const { database: db } = database([own]); const detail = await createCustomerOrderHistoryRepository(db as never).detail(own.id, "customer-1");
  assert.deepEqual(detail?.timeline.map((event) => [event.kind, event.title]), [["PAYMENT_CONFIRMED", "Order confirmed"], ["FULFILLMENT", "Order received"], ["FULFILLMENT", "In production"], ["FULFILLMENT", "Shipped"]]);
  assert.equal(detail?.shipping?.recipient, "Ada Buyer"); assert.equal(detail?.shipments[0]?.trackingNumber, "1Z999AA10123456784"); assert.equal(JSON.stringify(detail).includes("actorSubject"), false); assert.equal(JSON.stringify(detail).includes("paymentRecord"), false);
});

test("non-durable orders have no detail", async () => {
  const row = makeRow("customer-1", "RECEIVED"); const { database: db } = database([row]); assert.equal(await createCustomerOrderHistoryRepository(db as never).detail(row.id, "customer-1"), null);
});

test("order detail page authenticates before reading and has no actor projection", () => {
  const source = readFileSync("app/account/orders/[orderId]/page.tsx", "utf8");
  assert.match(source, /requireCurrentCustomer/); assert.ok(source.indexOf("requireCurrentCustomer") < source.indexOf("customerOrderHistoryRepository.detail")); assert.doesNotMatch(source, /actorSubject/);
});
