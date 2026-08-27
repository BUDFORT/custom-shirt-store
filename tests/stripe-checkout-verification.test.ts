import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { createStripeCheckoutVerificationService } from "../lib/payments/stripe/checkout-verification.ts";
import { hashCheckoutIntentSnapshot, type CheckoutIntentSnapshotV4 } from "../lib/payments/stripe/checkout-intent.ts";
import { StripePaymentError } from "../lib/payments/stripe/errors.ts";

const ship = { recipient: "Ada Lovelace", line1: "1 Test Way", city: "New York", region: "NY", postalCode: "10001", countryCode: "US" };
const stripeAddress = { line1: ship.line1, city: ship.city, state: ship.region, postal_code: ship.postalCode, country: ship.countryCode };
const created = 1_788_200_000;

function fixture(options: { automaticTax?: boolean; status?: string; amountTotal?: number; currency?: string; snapshotHash?: string; snapshotVersion?: number; checkoutIntentId?: string; sessionBinding?: string | null; intentStatus?: string; tax?: boolean; customerId?: string | null } = {}) {
  const taxCents = options.tax ? 744 : 0;
  const snapshot: CheckoutIntentSnapshotV4 = {
    schemaVersion: 4,
    cartId: "cart-verified",
    cartRevision: 9,
    customer: { email: "ada@example.test", firstName: "Ada", lastName: "Lovelace", phone: "555-0100" },
    customerId: options.customerId === undefined ? "customer-1" : options.customerId,
    shippingAddress: ship,
    billingAddress: ship,
    items: [{ lineId: "line-1", lineKey: JSON.stringify(["variant-1", "design-1"]), productId: "product-1", variantId: "variant-1", designId: "design-1", sku: "SKU-1", productName: "Custom shirt", variantDescription: "Black / M", quantity: 2, unitPriceCents: 4800, lineTotalCents: 9600, designSnapshot: { designId: "design-1", version: 3, designHash: "design-hash", printSchemaVersion: 1, configuration: { schemaVersion: 1, printSchemaVersion: 1, views: { front: { printArea: { id: "front", widthUnits: 3000, heightUnits: 3000 }, layers: [] }, back: { printArea: { id: "back", widthUnits: 3000, heightUnits: 3000 }, layers: [] } } }, assets: [{ id: "asset-1", fileName: "art.png", contentType: "image/png", sha256: "asset-hash" }] } }],
    pricing: { currency: "USD", subtotalCents: 9600, discountCents: 0, shippingCents: 800, taxCents, totalCents: 10400 + taxCents, shippingServiceId: "usps-ground-advantage-v1" },
    shipping: { policyVersion: "shipping-v1", serviceId: "usps-ground-advantage-v1", serviceName: "USPS Ground Advantage", amountCents: 800, currency: "USD", merchandiseSubtotalCents: 9600, discountCents: 0, merchandiseSubtotalAfterDiscountCents: 9600, freeShippingThresholdCents: 10000, itemQuantityForRate: 2, destination: { countryCode: "US", region: "NY", eligibility: "ELIGIBLE" } },
    ...(options.tax ? { tax: { policyVersion: "tax-v1", provider: "stripe-tax", status: "PENDING_STRIPE_CALCULATION", destination: { countryCode: "US", region: "NY", postalCode: "10001" }, merchandiseSubtotalCents: 9600, discountCents: 0, shippingCents: 800, lines: [{ productId: "product-1", variantId: "variant-1", taxClass: "APPAREL", stripeTaxCode: "txcd_30011000", quantity: 2, unitPriceCents: 4800, lineSubtotalCents: 9600 }] } } : {}),
    validatedAt: new Date(created * 1000).toISOString(),
  };
  const hash = hashCheckoutIntentSnapshot(snapshot);
  const metadata = { checkoutIntentId: options.checkoutIntentId ?? "ci_verified", snapshotHash: options.snapshotHash ?? hash, snapshotVersion: String(options.snapshotVersion ?? 4), correlationId: "corr-verified" };
  const intent = { id: "ci_verified", status: options.intentStatus ?? "SESSION_CREATED", snapshotVersion: 4, snapshot, snapshotHash: hash, cartId: snapshot.cartId, cartRevision: snapshot.cartRevision, customerId: snapshot.customerId, customerEmail: snapshot.customer.email, currency: "USD", subtotalCents: 9600, discountCents: 0, shippingCents: 800, taxCents, totalCents: 10400 + taxCents, correlationId: "corr-verified", stripeCheckoutSessionId: options.sessionBinding === undefined ? "cs_verified" : options.sessionBinding };
  const lineItem = { quantity: 2, amount_tax: options.tax ? 680 : 0, price: { unit_amount: 4800, product: { deleted: false, name: "Custom shirt", description: "Black / M", metadata: { productId: "product-1", variantId: "variant-1", designId: "design-1", sku: "SKU-1" }, ...(options.tax ? { tax_code: "txcd_30011000" } : {}) } } };
  const paymentMethod = { id: "pm_verified", billing_details: { name: ship.recipient, phone: "555-0100", address: stripeAddress } };
  const paymentIntent = { id: "pi_verified", created, payment_method: paymentMethod, shipping: { name: ship.recipient, address: stripeAddress } };
  const session = { id: "cs_verified", created, livemode: false, mode: "payment", payment_status: options.status ?? "paid", payment_intent: paymentIntent, customer_details: { email: snapshot.customer.email, name: ship.recipient, phone: "555-0100" }, amount_subtotal: 9600, amount_total: options.amountTotal ?? 10400 + taxCents, currency: options.currency ?? "usd", total_details: { amount_discount: 0, amount_shipping: 800, amount_tax: taxCents }, automatic_tax: { enabled: options.automaticTax ?? false }, shipping_cost: { amount_tax: options.tax ? 64 : 0 }, metadata } as unknown as Stripe.Checkout.Session;
  return { snapshot, hash, intent, session, lineItem: lineItem as unknown as Stripe.LineItem };
}

async function verify(options: Parameters<typeof fixture>[0] = {}) {
  const state = fixture(options);
  const calls: string[] = [];
  const database = { checkoutIntent: { findUnique: async ({ where }: { where: { id: string } }) => { calls.push(`intent:${where.id}`); return where.id === state.intent.id ? state.intent : null; } } };
  const stripe = { checkout: { sessions: { retrieve: async (id: string) => { calls.push(`retrieve:${id}`); return state.session; }, listLineItems: async (id: string) => { calls.push(`lines:${id}`); return { data: [state.lineItem] }; } } }, paymentIntents: { retrieve: async () => { throw new Error("expanded payment intent expected"); } }, paymentMethods: { retrieve: async () => { throw new Error("expanded payment method expected"); } } };
  const result = await createStripeCheckoutVerificationService(() => ({ secretKey: "sk_test_mock" }), database as never, () => stripe as never).retrieveVerifiedCheckout("cs_verified", { stripeEventId: "evt_verified", providerCreatedAt: new Date(created * 1000) });
  return { result, calls };
}

test("direct trusted retrieval verifies Stripe and CheckoutIntent facts without side effects", async () => {
  const { result, calls } = await verify({ automaticTax: false, customerId: "customer-1" });
  assert.deepEqual(calls, ["retrieve:cs_verified", "intent:ci_verified", "lines:cs_verified"]);
  assert.equal(result.checkoutIntentId, "ci_verified");
  assert.equal(result.customerId, "customer-1");
  assert.equal(result.cartId, "cart-verified");
  assert.equal(result.cartRevision, 9);
  assert.equal(result.items[0].lineId, "line-1");
  assert.equal(result.items[0].designId, "design-1");
  assert.equal(result.taxResult, undefined);
});

test("guest CheckoutIntent retains null customer authority", async () => {
  const { result } = await verify({ customerId: null });
  assert.equal(result.customerId, null);
});

test("automatic tax enabled verifies current Stripe Tax facts", async () => {
  const { result } = await verify({ automaticTax: true, tax: true });
  assert.equal(result.taxCents, 744);
  assert.equal(result.taxResult?.provider, "stripe-tax");
  assert.equal(result.taxResult?.shippingTaxCents, 64);
  assert.equal(result.taxResult?.lineTaxes[0].stripeTaxCode, "txcd_30011000");
});

test("already ORDER_CREATED CheckoutIntent can still be verified read-only", async () => {
  const { result } = await verify({ intentStatus: "ORDER_CREATED" });
  assert.equal(result.checkoutIntentId, "ci_verified");
});

test("unpaid sessions fail closed", async () => {
  await assert.rejects(() => verify({ status: "open" }), (error: unknown) => error instanceof StripePaymentError && (error.details as { verificationCode?: string }).verificationCode === "NOT_PAID");
});

test("trusted verification fails closed on authority mismatches", async () => {
  await assert.rejects(() => verify({ checkoutIntentId: "ci_missing" }), (error: unknown) => error instanceof StripePaymentError && (error.details as { verificationCode?: string }).verificationCode === "CHECKOUT_INTENT_NOT_FOUND");
  await assert.rejects(() => verify({ sessionBinding: "cs_wrong" }), (error: unknown) => error instanceof StripePaymentError && (error.details as { verificationCode?: string }).verificationCode === "SESSION_INTENT_MISMATCH");
  await assert.rejects(() => verify({ snapshotVersion: 3 }), (error: unknown) => error instanceof StripePaymentError && (error.details as { verificationCode?: string }).verificationCode === "UNSUPPORTED_SNAPSHOT_VERSION");
  await assert.rejects(() => verify({ snapshotHash: "wrong" }), (error: unknown) => error instanceof StripePaymentError && (error.details as { verificationCode?: string }).verificationCode === "SNAPSHOT_HASH_MISMATCH");
  await assert.rejects(() => verify({ amountTotal: 9999 }), (error: unknown) => error instanceof StripePaymentError && (error.details as { verificationCode?: string }).verificationCode === "AMOUNT_MISMATCH");
  await assert.rejects(() => verify({ currency: "eur" }), (error: unknown) => error instanceof StripePaymentError && (error.details as { verificationCode?: string }).verificationCode === "CURRENCY_MISMATCH");
});
