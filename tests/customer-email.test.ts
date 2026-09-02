import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCustomerEmailOutbox } from "../lib/customer-email/outbox.ts";
import { orderConfirmationMessage } from "../lib/customer-email/service.ts";

const order = { orderNumber: "TF-TEST", customerName: "A Buyer", accessUrl: "https://store.test/orders/guest/order?token=opaque", currency: "USD", totalCents: 2500, items: [{ productName: "Shirt", variantDescription: "Black / M", quantity: 1 }] };

test("signed-in and guest confirmations use one idempotent order-email contract", () => {
  const message = orderConfirmationMessage("buyer@example.test", order);
  assert.equal(message.idempotencyKey, "order-confirmation:TF-TEST");
  assert.match(message.text, /View your order: https:\/\/store\.test/);
  assert.doesNotMatch(message.html, /mockupSnapshot|r2|cloudflare/i);
});

test("provider failures persist FAILED and a later worker retry sends once", async () => {
  const row: any = { id: "email-1", type: "ORDER_CONFIRMED", recipientEmail: "buyer@example.test", payload: { kind: "ORDER_CONFIRMED", order }, attemptCount: 0, status: "PENDING", nextAttemptAt: new Date(0) };
  const db: any = { customerNotificationOutbox: {
    findMany: async () => [row],
    updateMany: async ({ where, data }: any) => { const states = where.status?.in ?? where.OR?.flatMap((branch: any) => branch.status?.in ?? (branch.status ? [branch.status] : [])) ?? []; if (!states.includes(row.status)) return { count: 0 }; Object.assign(row, data); return { count: 1 }; },
    update: async ({ data }: any) => (Object.assign(row, data), row),
  } };
  let sends = 0;
  const provider = { send: async () => { sends++; if (sends === 1) throw new Error("provider unavailable"); } };
  const worker = createCustomerEmailOutbox(db, provider);
  const now = new Date("2026-09-02T00:00:00Z");
  assert.deepEqual(await worker.deliverBatch(1, now), { attempted: 1, sent: 0, failed: 1 });
  assert.equal(row.status, "FAILED"); assert.equal(row.attemptCount, 1);
  row.nextAttemptAt = now;
  assert.deepEqual(await worker.deliverBatch(1, now), { attempted: 1, sent: 1, failed: 0 });
  assert.equal(row.status, "SENT"); assert.equal(sends, 2);
});

test("confirmation is enqueued in the existing transaction and email is post-commit only", () => {
  const source = readFileSync("lib/payments/stripe/reconciliation-service.ts", "utf8");
  assert.match(source, /tx\.customerNotificationOutbox\.create/);
  assert.match(source, /type: "ORDER_CONFIRMED"/);
  assert.match(source, /deliverEmailAfterCommit/);
  assert.ok(source.indexOf("await tx.customerNotificationOutbox.create") < source.lastIndexOf("await tx.paymentRecord.update"));
});

test("guest-order access requires an opaque token digest and is never a public artwork URL", () => {
  const source = readFileSync("lib/customer/orders/repository.ts", "utf8") + readFileSync("app/orders/guest/[orderId]/page.tsx", "utf8");
  assert.match(source, /timingSafeEqual/);
  assert.match(source, /guestAccessExpiresAt/);
  assert.doesNotMatch(source, /designAssetStorage|r2\.dev|cloudflarestorage/);
});
