import test from "node:test";
import assert from "node:assert/strict";
import { stripeSandboxConfig } from "../lib/payments/stripe/config.ts";
import { StripePaymentError } from "../lib/payments/stripe/errors.ts";
const env = (
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> => ({
  CHECKOUT_FOUNDATION: "enabled",
  STRIPE_PAYMENTS: "enabled",
  STRIPE_PAYMENT_MODE: "sandbox",
  STRIPE_SECRET_KEY: "sk_test_example_only",
  STRIPE_SHIPPING_RATE_IDS: "shr_standard,shr_express",
  SITE_URL: "http://localhost:3000",
  ...overrides,
});
test("sandbox accepts only explicit enabled test configuration", () =>
  assert.deepEqual(stripeSandboxConfig(env()), {
    enabled: true,
    mode: "sandbox",
    secretKey: "sk_test_example_only",
    shippingRateIds: ["shr_standard", "shr_express"],
    siteUrl: "http://localhost:3000",
  }));
test("disabled, missing, live mode, live keys, and shipping-rate configuration fail closed", () => {
  for (const value of [
    env({ STRIPE_PAYMENTS: "disabled" }),
    env({ STRIPE_SECRET_KEY: "" }),
    env({ STRIPE_PAYMENT_MODE: "live" }),
    env({ STRIPE_SECRET_KEY: "sk_live_forbidden" }),
    env({ STRIPE_SHIPPING_RATE_IDS: "" }),
    env({ STRIPE_SHIPPING_RATE_IDS: "shr_standard,shr_standard" }),
    env({ CHECKOUT_FOUNDATION: "disabled" }),
  ])
    assert.throws(() => stripeSandboxConfig(value), StripePaymentError);
});
test("site URL rejects public HTTP, credentials, query, and fragments", () => {
  for (const SITE_URL of [
    "http://example.com",
    "https://u:p@example.com",
    "https://example.com?q=1",
    "https://example.com/#x",
  ])
    assert.throws(
      () => stripeSandboxConfig(env({ SITE_URL })),
      StripePaymentError,
    );
});
