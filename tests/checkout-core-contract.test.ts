import test from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL ??=
  "postgresql://user:password@localhost:5432/checkout_core_contract_test";

const {
  buildAuthorizedCheckoutSnapshot,
  hashAuthorizedCheckoutSnapshot,
  parseAuthorizedCheckoutSnapshot,
  semanticPurchaseFingerprint,
} = await import("../lib/payments/stripe/checkout-intent.ts");
const { createStripeCheckoutVerificationService } =
  await import("../lib/payments/stripe/checkout-verification.ts");
const { StripePaymentError } = await import("../lib/payments/stripe/errors.ts");
const { projectPurchasedCart } = await import("../lib/checkout/confirmation-server.ts");

const item = (overrides: Record<string, unknown> = {}) => ({
  lineId: "line-1",
  productId: "product-1",
  variantId: "variant-1",
  designId: null,
  quantity: 2,
  unitPrice: { amountCents: 1250, currency: "USD" },
  sku: "TS-RED-M",
  productName: "Red shirt",
  color: "Red",
  size: "M",
  ...overrides,
});
const snapshot = () =>
  buildAuthorizedCheckoutSnapshot({
    cartId: "cart-1",
    cartRevision: 1,
    customerId: null,
    items: [item()] as never,
    designs: new Map(),
    authorizedAt: "2026-08-30T00:00:00.000Z",
  });
const address = {
  line1: "1 Main",
  city: "Brooklyn",
  state: "NY",
  postal_code: "11201",
  country: "US",
};
const stripeSession = (
  auth: ReturnType<typeof snapshot>,
  overrides: Record<string, unknown> = {},
) => ({
  id: "cs_1",
  livemode: false,
  mode: "payment",
  payment_status: "paid",
  currency: "usd",
  metadata: {
    checkoutIntentId: "ci_1",
    snapshotHash: hashAuthorizedCheckoutSnapshot(auth),
    correlationId: "corr-1",
  },
  payment_intent: "pi_1",
  amount_subtotal: auth.merchandiseSubtotalCents,
  amount_total: auth.merchandiseSubtotalCents,
  total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
  customer_details: {
    email: "buyer@example.com",
    name: "Ada Buyer",
    phone: "+15555550100",
  },
  customer: "cus_1",
  created: 1_700_000_000,
  ...overrides,
});
const verifier = (
  auth: ReturnType<typeof snapshot>,
  sessionOverrides: Record<string, unknown> = {},
  intentOverrides: Record<string, unknown> = {},
) =>
  createStripeCheckoutVerificationService(
    () => ({ secretKey: "sk_test" }),
    {
      checkoutIntent: {
        findUnique: async () => ({
          id: "ci_1",
          snapshot: auth,
          snapshotHash: hashAuthorizedCheckoutSnapshot(auth),
          cartId: "cart-1",
          cartRevision: null,
          currency: "USD",
          correlationId: "corr-1",
          stripeCheckoutSessionId: null,
          ...intentOverrides,
        }),
        update: async () => ({}),
      },
    },
    () => ({
      checkout: {
        sessions: {
          retrieve: async () => stripeSession(auth, sessionOverrides) as never,
        },
      },
      paymentIntents: {
        retrieve: async () =>
          ({
            id: "pi_1",
            created: 1_700_000_000,
            shipping: { name: "Ada Buyer", address },
            payment_method: { billing_details: { name: "Ada Buyer", address } },
          }) as never,
      },
      paymentMethods: {
        retrieve: async () =>
          ({ billing_details: { name: "Ada Buyer", address } }) as never,
      },
    }),
  );

test("authorized snapshot parses only immutable merchandise facts and needs no customer contact/address", () => {
  const auth = snapshot(),
    parsed = parseAuthorizedCheckoutSnapshot(auth);
  assert.equal(parsed.customerId, null);
  assert.equal(parsed.merchandiseSubtotalCents, 2500);
  assert.equal(parsed.lines[0].unitPriceCents, 1250);
  assert.equal(parsed.lines[0].skuSnapshot, "TS-RED-M");
  assert.throws(
    () =>
      parseAuthorizedCheckoutSnapshot({ ...auth, merchandiseSubtotalCents: 1 }),
    StripePaymentError,
  );
  assert.throws(
    () =>
      parseAuthorizedCheckoutSnapshot({
        ...auth,
        lines: [{ ...auth.lines[0], quantity: 0 }],
      }),
    StripePaymentError,
  );
});

test("confirmation projects the raw stable cart line ID, not the fingerprint identity", () => {
  const auth = snapshot();
  const purchased = projectPurchasedCart({ cartId: "cart-1", cartRevision: 1, snapshot: auth });
  assert.equal(auth.lines[0].lineId, "line-1");
  assert.equal(purchased?.lines[0].lineId, "line-1");
  const legacy = { ...auth, lines: auth.lines.map((line) => { const { lineId, ...legacyLine } = line; void lineId; return legacyLine; }) };
  assert.equal(projectPurchasedCart({ cartId: "cart-1", cartRevision: null, snapshot: legacy })?.lines[0].lineId, "line-1");
  assert.equal(projectPurchasedCart({ cartId: "cart-1", cartRevision: null, snapshot: { ...legacy, cartRevision: undefined } })?.cartRevision, 1);
});

test("semantic fingerprint is stable for display refreshes and changes for purchase identity", () => {
  const base = {
    lineIdentity: "line-1",
    productVariantId: "variant-1",
    designId: null,
    quantity: 1,
  };
  const fingerprint = semanticPurchaseFingerprint([base]);
  assert.equal(
    fingerprint,
    semanticPurchaseFingerprint([
      {
        ...base,
        ...({ productNameSnapshot: "A refresh", unitPriceCents: 99 } as object),
      },
    ]),
  );
  for (const changed of [
    { quantity: 2 },
    { productVariantId: "variant-2" },
    { designId: "design-2" },
    { lineIdentity: "line-2" },
  ])
    assert.notEqual(
      fingerprint,
      semanticPurchaseFingerprint([{ ...base, ...changed }]),
    );
});

test("Stripe verification returns verified facts including collected contact and shipping", async () => {
  const auth = snapshot(),
    verified = await verifier(auth).retrieveVerifiedCheckout("cs_1");
  assert.equal(verified.merchandiseSubtotalCents, 2500);
  assert.equal(verified.customer.email, "buyer@example.com");
  assert.equal(verified.shippingAddress.countryCode, "US");
  assert.equal(verified.billingAddress.city, "Brooklyn");
  assert.equal(verified.totalCents, 2500);
});

test("Stripe Session supplies the selected shipping rate, amount, and collected shipping address", async () => {
  const auth = snapshot();
  const verified = await verifier(auth, {
    amount_total: 3000,
    total_details: { amount_discount: 0, amount_shipping: 500, amount_tax: 0 },
    shipping_cost: {
      shipping_rate: { id: "shr_ground", display_name: "Ground" },
    },
    collected_information: {
      shipping_details: {
        name: "Stripe Recipient",
        address: { ...address, line1: "2 Stripe Way" },
      },
    },
  }).retrieveVerifiedCheckout("cs_1");
  assert.deepEqual(verified.shippingOption, {
    id: "shr_ground",
    name: "Ground",
  });
  assert.equal(verified.shippingCents, 500);
  assert.equal(verified.shippingAddress.recipient, "Stripe Recipient");
  assert.equal(verified.shippingAddress.line1, "2 Stripe Way");
});

for (const [name, sessionOverrides, intentOverrides] of [
  [
    "authorization hash",
    {
      metadata: {
        checkoutIntentId: "ci_1",
        snapshotHash: "wrong",
        correlationId: "corr-1",
      },
    },
    {},
  ],
  [
    "correlation",
    {
      metadata: {
        checkoutIntentId: "ci_1",
        snapshotHash: "same",
        correlationId: "wrong",
      },
    },
    {},
  ],
  ["currency", { currency: "eur" }, {}],
  ["subtotal", { amount_subtotal: 2499, amount_total: 2499 }, {}],
  ["malformed total", { amount_total: null }, {}],
] as const)
  test(`Stripe verification rejects ${name} mismatch`, async () => {
    const auth = snapshot();
    const overrides =
      name === "correlation"
        ? {
            ...sessionOverrides,
            metadata: {
              checkoutIntentId: "ci_1",
              snapshotHash: hashAuthorizedCheckoutSnapshot(auth),
              correlationId: "wrong",
            },
          }
        : sessionOverrides;
    await assert.rejects(
      () =>
        verifier(
          auth,
          overrides as Record<string, unknown>,
          intentOverrides,
        ).retrieveVerifiedCheckout("cs_1"),
      StripePaymentError,
    );
  });

for (const [name, amounts, valid] of [
  [
    "no adjustments",
    {
      amount_discount: 0,
      amount_shipping: 0,
      amount_tax: 0,
      amount_total: 2500,
    },
    true,
  ],
  [
    "shipping",
    {
      amount_discount: 0,
      amount_shipping: 500,
      amount_tax: 0,
      amount_total: 3000,
    },
    true,
  ],
  [
    "tax",
    {
      amount_discount: 0,
      amount_shipping: 0,
      amount_tax: 200,
      amount_total: 2700,
    },
    true,
  ],
  [
    "discount",
    {
      amount_discount: 300,
      amount_shipping: 0,
      amount_tax: 0,
      amount_total: 2200,
    },
    true,
  ],
  [
    "combined",
    {
      amount_discount: 300,
      amount_shipping: 500,
      amount_tax: 200,
      amount_total: 2900,
    },
    true,
  ],
  [
    "integrity mismatch",
    {
      amount_discount: 300,
      amount_shipping: 500,
      amount_tax: 200,
      amount_total: 2899,
    },
    false,
  ],
] as const)
  test(`Stripe amount integrity: ${name}`, async () => {
    const auth = snapshot();
    const service = verifier(auth, {
      amount_total: amounts.amount_total,
      total_details: amounts,
    });
    if (valid)
      assert.equal(
        (await service.retrieveVerifiedCheckout("cs_1")).totalCents,
        amounts.amount_total,
      );
    else
      await assert.rejects(
        () => service.retrieveVerifiedCheckout("cs_1"),
        StripePaymentError,
      );
  });
