import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
process.env.DATABASE_URL ??= "postgresql://user:password@localhost:5432/customer_order_reorder_test";
const { createCustomerReorderService } = await import("../lib/customer/orders/reorder.ts");

type Status = "ORDER_CREATED" | "REFUND_REQUIRED" | "REFUNDED" | "RECEIVED" | "REVIEW_REQUIRED";
const row = (status: Status, customerId = "customer-1", paymentEvent = false) => ({
  id: "order-1",
  customerId,
  paymentRecord: { status },
  paymentEvent,
  items: [{ id: "item-1", productVariantId: "variant-exact", designId: null, quantity: 2, productNameSnapshot: "Historical Tee", variantDescriptionSnapshot: "Ink / M", skuSnapshot: "OLD-SKU", unitPriceCents: 4800 }],
});

function service(value: ReturnType<typeof row> | null) {
  const findFirst = async ({ where }: { where: { id: string; customerId: string; paymentRecord: { is: { status: { in: readonly string[] } } } } }) => {
    if (!value || where.id !== value.id || where.customerId !== value.customerId || !where.paymentRecord.is.status.in.includes(value.paymentRecord.status)) return null;
    return value;
  };
  return createCustomerReorderService({ order: { findFirst } } as never);
}

test("uses authenticated customer scope and the durable post-order allowlist", async () => {
  const result = await service(row("ORDER_CREATED")).prepare("order-1", "customer-1");
  assert.equal(result?.items[0].variantId, "variant-exact");
  assert.equal(result?.items[0].designId, null);
});

test("confirm-before-webhook order is reorderable without PaymentEvent", async () => {
  const result = await service(row("ORDER_CREATED", "customer-1", false)).prepare("order-1", "customer-1");
  assert.ok(result);
});

for (const status of ["REFUND_REQUIRED", "REFUNDED"] as const) {
  test(`${status} remains reorderable`, async () => {
    assert.ok(await service(row(status)).prepare("order-1", "customer-1"));
  });
}

for (const status of ["RECEIVED", "REVIEW_REQUIRED"] as const) {
  test(`${status} is excluded from reorder`, async () => {
    assert.equal(await service(row(status)).prepare("order-1", "customer-1"), null);
  });
}

test("other customers, guests, and missing orders receive no candidates", async () => {
  assert.equal(await service(row("ORDER_CREATED", "customer-2")).prepare("order-1", "customer-1"), null);
  assert.equal(await service(row("ORDER_CREATED", "customer-1")).prepare("missing", "customer-1"), null);
  assert.equal(await service(null).prepare("order-1", "customer-1"), null);
});

test("candidate uses stable IDs and exposes historical facts only for display", async () => {
  const result = await service(row("ORDER_CREATED")).prepare("order-1", "customer-1");
  assert.deepEqual(result?.items[0], {
    orderItemId: "item-1",
    variantId: "variant-exact",
    designId: null,
    quantity: 2,
    historicalName: "Historical Tee",
    historicalVariant: "Ink / M",
    historicalColor: "Ink",
    historicalSize: "M",
    historicalUnitPriceCents: 4800,
  });
  assert.equal("skuSnapshot" in (result?.items[0] ?? {}), false);
});

test("route authenticates before scoped reorder preparation and uses no browser customer identity", () => {
  const source = readFileSync("app/api/account/orders/[orderId]/reorder/route.ts", "utf8");
  assert.match(source, /requireCurrentCustomerApi/);
  assert.match(source, /prepare\(orderId, customer\.id\)/);
  assert.doesNotMatch(source, /customerId.*request|request.*customerId|email/);
});

test("reorder action uses the existing sequential add flow and reports current price changes", () => {
  const source = readFileSync("components/account/OrderReorderAction.tsx", "utf8");
  assert.match(source, /addItem/);
  assert.match(source, /for \(const item of prepared\.items\)/);
  assert.match(source, /currentUnitPriceCents/);
  assert.match(source, /Price updated/);
  assert.doesNotMatch(source, /localStorage|unitPriceCents:/);
});
