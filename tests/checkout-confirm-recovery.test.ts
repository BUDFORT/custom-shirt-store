import test from "node:test";
import assert from "node:assert/strict";
import { createCheckoutConfirmationRecoveryService } from "../lib/checkout/confirmation-recovery.ts";
import { StripePaymentError } from "../lib/payments/stripe/errors.ts";
import { hashCheckoutIntentSnapshot, type CheckoutIntentSnapshotV4 } from "../lib/payments/stripe/checkout-intent.ts";
import type { VerifiedStripeCheckout } from "../lib/payments/stripe/webhook-types.ts";

const createdAt = new Date("2026-08-26T12:00:00Z");
const shippingAddress = { recipient: "Ada Lovelace", line1: "1 Test Way", city: "New York", region: "NY", postalCode: "10001", countryCode: "US" };
const snapshot: CheckoutIntentSnapshotV4 = {
  schemaVersion: 4,
  cartId: "cart-1",
  cartRevision: 3,
  customer: { email: "ada@example.test", firstName: "Ada", lastName: "Lovelace" },
  customerId: "cust-1",
  shippingAddress,
  billingAddress: shippingAddress,
  items: [{ lineId: "line-1", lineKey: JSON.stringify(["variant-1", null]), productId: "product-1", variantId: "variant-1", sku: "SKU-1", productName: "Custom shirt", variantDescription: "Black / M", quantity: 2, unitPriceCents: 4800, lineTotalCents: 9600 }],
  pricing: { currency: "USD", subtotalCents: 9600, discountCents: 0, shippingCents: 800, taxCents: 0, totalCents: 10400, shippingServiceId: "usps-ground-advantage-v1" },
  shipping: { policyVersion: "shipping-v1", serviceId: "usps-ground-advantage-v1", serviceName: "USPS Ground Advantage", amountCents: 800, currency: "USD", merchandiseSubtotalCents: 9600, discountCents: 0, merchandiseSubtotalAfterDiscountCents: 9600, freeShippingThresholdCents: 10000, itemQuantityForRate: 2, destination: { countryCode: "US", region: "NY", eligibility: "ELIGIBLE" } },
  validatedAt: createdAt.toISOString(),
};
const snapshotHash = hashCheckoutIntentSnapshot(snapshot);
const order = {
  orderNumber: "TF-20260826-ABC12345",
  createdAt,
  currency: "USD",
  subtotalCents: 9600,
  shippingCents: 800,
  taxCents: 0,
  totalCents: 10400,
  shippingServiceName: "USPS Ground Advantage",
  shippingDestinationRegion: "NY",
  shippingDestinationCountryCode: "US",
  customerId: "cust-1",
  shippingAddress: { city: "New York", region: "NY", postalCode: "10001", countryCode: "US" },
  items: [{ productVariantId: "variant-1", productNameSnapshot: "Custom shirt", variantDescriptionSnapshot: "Black / M", quantity: 2, lineTotalCents: 9600, designId: null }],
};
const verified: VerifiedStripeCheckout = {
  checkoutIntentId: "ci-1",
  customerId: "cust-1",
  cartId: "cart-1",
  cartRevision: 3,
  snapshotVersion: 4,
  snapshotHash,
  correlationId: "corr-1",
  stripeCheckoutSessionId: "cs_test_confirm_12345678",
  stripePaymentIntentId: "pi-1",
  eventType: "checkout.session.completed",
  currency: "USD",
  customer: { email: "ada@example.test", name: "Ada Lovelace" },
  shippingAddress,
  billingAddress: shippingAddress,
  items: [{ lineId: "line-1", productId: "product-1", variantId: "variant-1", sku: "SKU-1", productName: "Custom shirt", variantDescription: "Black / M", unitPriceCents: 4800, quantity: 2, lineTotalCents: 9600 }],
  subtotalCents: 9600,
  discountCents: 0,
  shippingCents: 800,
  taxCents: 0,
  totalCents: 10400,
  paidAt: createdAt,
  providerCreatedAt: createdAt,
  intentMetadata: { checkoutIntentId: "ci-1", snapshotHash, snapshotVersion: 4, correlationId: "corr-1" },
};

function harness(options: { status?: string; paymentStatus?: string; hasOrder?: boolean; customerId?: string | null; customer?: { id: string; email: string } | null; verifierError?: unknown; reconcileStatus?: "processed" | "duplicate" | "review_required" } = {}) {
  let reconcileCalls = 0;
  let state = {
    id: "ci-1",
    status: options.status ?? "SESSION_CREATED",
    customerId: options.customerId === undefined ? "cust-1" : options.customerId,
    customerEmail: "ada@example.test",
    cartId: "cart-1",
    cartRevision: 3,
    snapshot,
    paymentRecord: options.hasOrder ? { status: options.paymentStatus ?? "ORDER_CREATED", order } : options.paymentStatus ? { status: options.paymentStatus, order: null } : null,
  };
  const database = {
    checkoutIntent: { findUnique: async () => state },
    order: { findUnique: async () => state.paymentRecord?.order ?? null },
  };
  const service = createCheckoutConfirmationRecoveryService({
    database: database as never,
    verifier: { retrieveVerifiedCheckout: async () => { if (options.verifierError) throw options.verifierError; return { ...verified, customerId: state.customerId }; } },
    reconciliation: {
      processVerifiedPayment: async () => {
        reconcileCalls += 1;
        if (options.reconcileStatus === "review_required") return { status: "review_required" as const, paymentRecordId: "pay-1" };
        state = { ...state, status: "ORDER_CREATED", paymentRecord: { status: "ORDER_CREATED", order } };
        return { status: options.reconcileStatus ?? "processed" as const, paymentRecordId: "pay-1", orderId: "order-1", orderNumber: order.orderNumber };
      },
    },
    currentCustomer: async () => options.customer ?? null,
  });
  return { service, calls: () => reconcileCalls };
}

test("existing order fast path returns confirmation without reconciliation", async () => {
  const { service, calls } = harness({ hasOrder: true, customer: { id: "cust-1", email: "ada@example.test" } });
  const result = await service.confirm("cs_test_confirm_12345678");
  assert.equal(result.status, "ORDER_CONFIRMED");
  assert.equal(calls(), 0);
  assert.equal(result.status === "ORDER_CONFIRMED" && result.order.orderNumber, order.orderNumber);
  assert.deepEqual(result.status === "ORDER_CONFIRMED" && result.purchasedCart, { cartId: "cart-1", cartRevision: 3, lines: [{ lineId: "line-1", quantity: 2 }] });
});

test("paid redirect before webhook invokes unified reconciliation then returns the order", async () => {
  const { service, calls } = harness();
  const result = await service.confirm("cs_test_confirm_12345678");
  assert.equal(result.status, "ORDER_CONFIRMED");
  assert.equal(calls(), 1);
});

test("unpaid session maps to payment-not-confirmed and does not reconcile", async () => {
  const error = new StripePaymentError("STRIPE_UNAVAILABLE", "not paid", 503, { verificationCode: "NOT_PAID" });
  const { service, calls } = harness({ verifierError: error });
  assert.deepEqual(await service.confirm("cs_test_confirm_12345678"), { status: "PAYMENT_NOT_CONFIRMED" });
  assert.equal(calls(), 0);
});

test("review-required state and reconciliation result are safe customer states", async () => {
  assert.deepEqual(await harness({ status: "REVIEW_REQUIRED" }).service.confirm("cs_test_confirm_12345678"), { status: "ORDER_REQUIRES_REVIEW" });
  assert.deepEqual(await harness({ reconcileStatus: "review_required" }).service.confirm("cs_test_confirm_12345678"), { status: "ORDER_REQUIRES_REVIEW" });
});

test("repeat confirmation returns the same order and reconciles only once", async () => {
  const { service, calls } = harness();
  const results = [];
  for (let index = 0; index < 5; index += 1) results.push(await service.confirm("cs_test_confirm_12345678"));
  assert.equal(results.every((result) => result.status === "ORDER_CONFIRMED"), true);
  assert.equal(calls(), 1);
});

test("signed-in, guest, and cross-customer access follow CheckoutIntent authority", async () => {
  assert.equal((await harness({ hasOrder: true, customer: { id: "cust-1", email: "ada@example.test" } }).service.confirm("cs_test_confirm_12345678")).status, "ORDER_CONFIRMED");
  assert.equal((await harness({ hasOrder: true, customer: null }).service.confirm("cs_test_confirm_12345678")).status, "ORDER_CONFIRMED");
  assert.deepEqual(await harness({ hasOrder: true, customer: { id: "cust-2", email: "other@example.test" } }).service.confirm("cs_test_confirm_12345678"), { status: "INVALID_SESSION" });
});

test("wrong session binding and other verifier authority failures are invalid sessions", async () => {
  const error = new StripePaymentError("INVALID_REQUEST", "mismatch", 400, { verificationCode: "SESSION_INTENT_MISMATCH" });
  assert.deepEqual(await harness({ verifierError: error }).service.confirm("cs_test_confirm_12345678"), { status: "INVALID_SESSION" });
});
