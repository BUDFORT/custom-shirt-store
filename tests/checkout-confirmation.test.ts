import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseConfirmationResult } from "../lib/checkout/confirmation.ts";

const order = {
  orderNumber: "TF-20260825-B7DD0021",
  createdAt: "2026-08-25T08:31:42.538Z",
  currency: "USD",
  subtotalCents: 50,
  shippingCents: 599,
  taxCents: 0,
  totalCents: 649,
  shippingServiceName: "USPS Ground Advantage",
  shippingDestinationRegion: "VA",
  shippingDestinationCountryCode: "US",
  customerId: "customer-1",
  shippingAddress: { city: "norfolk", region: "VA", postalCode: "23509", countryCode: "US" },
  items: [{ productVariantId: "variant-1", productNameSnapshot: "MYLAR 4X5", variantDescriptionSnapshot: "black / 4x5", quantity: 1, lineTotalCents: 50, designId: "design-1" }],
};

const client = readFileSync(new URL("../app/checkout/success/ConfirmationClient.tsx", import.meta.url), "utf8");
const statusRoute = readFileSync(new URL("../app/api/checkout/status/route.ts", import.meta.url), "utf8");
const confirmRoute = readFileSync(new URL("../app/api/checkout/confirm/route.ts", import.meta.url), "utf8");
const recovery = readFileSync(new URL("../lib/checkout/confirmation-recovery.ts", import.meta.url), "utf8");
const intentRepository = readFileSync(new URL("../lib/payments/stripe/checkout-intent-repository.ts", import.meta.url), "utf8");

test("a first PAID_ORDER_READY response is accepted for an already-paid refresh", () => {
  const result = parseConfirmationResult({ status: "PAID_ORDER_READY", order });
  assert.equal(result.status, "PAID_ORDER_READY");
  assert.equal(result.order.orderNumber, order.orderNumber);
});

test("PROCESSING to PAID_ORDER_READY preserves the final confirmation DTO", () => {
  const responses = [
    { status: "PROCESSING" },
    { status: "PROCESSING" },
    { status: "PAID_ORDER_READY", order },
  ].map(parseConfirmationResult);
  const final = responses.at(-1);
  assert.equal(final?.status, "PAID_ORDER_READY");
  assert.equal(final?.order.orderNumber, order.orderNumber);
});

test("invalid paid responses are rejected instead of silently becoming processing", () => {
  assert.throws(() => parseConfirmationResult({ status: "PAID_ORDER_READY" }), /missing a valid order/);
  assert.throws(() => parseConfirmationResult({ status: "ORDER_CONFIRMED", order, purchasedCart: { cartId: "cart-1" } }), /missing valid confirmation data/);
});

test("ORDER_CONFIRMED response preserves order and purchased cart identity", () => {
  const result = parseConfirmationResult({ status: "ORDER_CONFIRMED", order, purchasedCart: { cartId: "cart-1", cartRevision: 2, lines: [{ lineId: "line-1", quantity: 1 }] } });
  assert.equal(result.status, "ORDER_CONFIRMED");
  assert.equal(result.order.orderNumber, order.orderNumber);
  assert.equal(result.purchasedCart?.lines[0].lineId, "line-1");
});

test("embedded checkout persists the cart revision needed by confirmation", () => {
  assert.match(intentRepository, /cartRevision:\s*input\.snapshot\.cartRevision/);
});

test("confirmation client settles only authoritative confirmed carts", () => {
  assert.match(client, /\/api\/checkout\/confirm/);
  assert.match(client, /method: "POST"/);
  assert.match(client, /status === "ORDER_CONFIRMED"/);
  assert.match(client, /status === "PAID_ORDER_READY"/);
  assert.match(client, /Order Confirmation/);
  assert.match(client, /Order #\{order\.orderNumber\}/);
  assert.match(client, /CONFIRMATION_RECOVERY_RESPONSE/);
  assert.match(client, /CONFIRMATION_STATE_TRANSITION/);
  assert.match(client, /CONFIRMATION_RENDER/);
  assert.match(client, /cache: "no-store"/);
  assert.match(client, /setResult\(next\)/);
  assert.match(client, /useCart/);
  assert.match(client, /if \(!hydrated\) return/);
  assert.match(client, /status === "ORDER_CONFIRMED" && next\.purchasedCart/);
  assert.doesNotMatch(client, /CONFIRMATION_CART_CLEANUP_ERROR/);
  assert.doesNotMatch(client, /setResult\(\{ status: "PROCESSING" \}\)/);
});

test("unpaid and review outcomes cannot invoke cart cleanup", () => {
  const cleanupGate = client.match(/if \(next\.status === "ORDER_CONFIRMED" && next\.purchasedCart\) \{[\s\S]*?clearPurchased\(next\.purchasedCart\);[\s\S]*?\}/);
  assert.ok(cleanupGate);
  assert.doesNotMatch(cleanupGate![0], /PAYMENT_NOT_CONFIRMED|ORDER_REQUIRES_REVIEW|PAID_ORDER_READY/);
});

test("confirm endpoint uses shared verifier and unified reconciliation", () => {
  assert.match(confirmRoute, /POST/);
  assert.match(confirmRoute, /sessionId/);
  assert.doesNotMatch(confirmRoute, /customerId|amount|currency|orderId|cartDetails|designDetails/);
  assert.match(confirmRoute, /createStripeCheckoutVerificationService/);
  assert.match(confirmRoute, /createPaymentReconciliationService/);
  assert.match(recovery, /retrieveVerifiedCheckout\(sessionId\)/);
  assert.match(recovery, /processVerifiedPayment\(verified\)/);
  assert.match(recovery, /ORDER_CONFIRMED/);
  assert.match(recovery, /PAYMENT_NOT_CONFIRMED/);
  assert.match(recovery, /ORDER_REQUIRES_REVIEW/);
  assert.match(recovery, /RETRYABLE_ERROR/);
  assert.match(recovery, /INVALID_SESSION/);
});

test("status endpoint uses CheckoutIntent authority for CX4-A states", () => {
  assert.match(statusRoute, /status: true, customerId: true, customerEmail: true/);
  assert.match(statusRoute, /intent\.customerId !== customer\.id/);
  assert.match(statusRoute, /intent\.status === "REVIEW_REQUIRED"/);
  assert.match(statusRoute, /intent\.status === "ORDER_CREATED"/);
  assert.match(statusRoute, /status: "PAID_ORDER_READY"/);
  assert.doesNotMatch(statusRoute, /status: "FAILED"[\s\S]*REVIEW_REQUIRED/);
});
