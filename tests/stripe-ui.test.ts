import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const embedded = readFileSync(
  new URL("../components/checkout/EmbeddedCheckout.tsx", import.meta.url),
  "utf8",
);
const endpoint = readFileSync(
  new URL(
    "../app/api/payments/stripe/embedded-session/route.ts",
    import.meta.url,
  ),
  "utf8",
);
test("embedded checkout uses Stripe's component and fetches a server-created client secret", () => {
  assert.match(embedded, /EmbeddedCheckoutProvider/);
  assert.match(embedded, /fetchClientSecret/);
  assert.match(embedded, /embedded-session/);
  assert.match(embedded, /clientSecret/);
  assert.doesNotMatch(
    embedded,
    /localStorage|sessionStorage|document\.cookie|indexedDB/,
  );
  assert.match(endpoint, /createEmbeddedStripePaymentService/);
  assert.match(endpoint, /getCurrentCustomer/);
});
test("return pages preserve payment authority and cancellation keeps cart safe", () => {
  const status = readFileSync(
    new URL("../app/api/checkout/status/route.ts", import.meta.url),
    "utf8",
  );
  const confirm = readFileSync(
    new URL("../app/api/checkout/confirm/route.ts", import.meta.url),
    "utf8",
  );
  const success = readFileSync(
    new URL("../app/checkout/success/ConfirmationClient.tsx", import.meta.url),
    "utf8",
  );
  const cancelled = readFileSync(
    new URL("../app/checkout/cancelled/page.tsx", import.meta.url),
    "utf8",
  );
  const webhook = readFileSync(
    new URL("../app/webhook/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(status, /checkoutIntent\.findUnique/);
  assert.match(status, /paymentRecord/);
  assert.match(status, /order/);
  assert.match(status, /REVIEW_REQUIRED/);
  assert.match(status, /PAID_ORDER_READY/);
  assert.match(confirm, /createStripeCheckoutVerificationService/);
  assert.match(confirm, /createPaymentReconciliationService/);
  assert.match(success, /ORDER_CONFIRMED/);
  assert.match(success, /clearPurchased/);
  assert.match(success, /Order Confirmation/);
  assert.match(success, /Payment: Paid/);
  assert.match(success, /Continue Shopping/);
  assert.match(success, /My Account/);
  assert.match(
    success,
    /Your order has been received and will move into production/,
  );
  assert.match(webhook, /api\/payments\/stripe\/webhook\/route/);
  assert.doesNotMatch(
    success,
    /localStorage\.removeItem|Verified test payment|Stripe sandbox|webhook|reconciliation|PaymentRecord/,
  );
  assert.match(cancelled, /Payment was not completed/);
  assert.match(cancelled, /cart .* still available/);
  assert.doesNotMatch(cancelled, /clearPurchased|localStorage\.removeItem/);
});
test("the server supplies configured Stripe Shipping Rates and browser checkout input has no shipping authority", () => {
  const gateway = readFileSync(
    new URL("../lib/payments/stripe/gateway.ts", import.meta.url),
    "utf8",
  );
  const request = readFileSync(
    new URL("../lib/payments/stripe/embedded-request.ts", import.meta.url),
    "utf8",
  );
  assert.match(gateway, /shippingRateIds\.map/);
  assert.match(gateway, /shipping_rate/);
  assert.doesNotMatch(gateway, /shipping_rate_data/);
  assert.doesNotMatch(
    request,
    /shippingCents|shippingAddress|shippingSelection/,
  );
});
