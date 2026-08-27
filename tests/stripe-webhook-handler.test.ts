import test from "node:test";
import assert from "node:assert/strict";
import { createStripeWebhookHandler } from "../lib/payments/stripe/webhook-handler.ts";

const request = () => new Request("http://localhost/webhook", {
  method: "POST",
  headers: { "stripe-signature": "sig" },
  body: "payload",
});

test("webhook handler waits for reconciliation before returning 200", async () => {
  let release!: () => void;
  let settled = false;
  const service = {
    async handle() {
      await new Promise<void>((resolve) => { release = resolve; });
      return { status: "processed" as const, paymentRecordId: "payment-1", orderId: "order-1" };
    },
  };
  const responsePromise = createStripeWebhookHandler(service)(request()).then((response) => {
    settled = true;
    return response;
  });
  while (!release) await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(settled, false);
  release();
  const response = await responsePromise;
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { received: true, status: "processed" });
});

test("genuine reconciliation failure returns non-2xx", async () => {
  const response = await createStripeWebhookHandler({
    async handle() { throw new Error("database unavailable"); },
  })(request());
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    error: { code: "STRIPE_UNAVAILABLE", message: "Stripe webhook processing failed and will be retried." },
  });
});

test("already-processed replay returns safe 2xx without creating another payment", async () => {
  let calls = 0;
  const response = await createStripeWebhookHandler({
    async handle() {
      calls += 1;
      return { status: "duplicate" as const, paymentRecordId: "payment-1", orderId: "order-1" };
    },
  })(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { received: true, status: "duplicate" });
  assert.equal(calls, 1);
});
