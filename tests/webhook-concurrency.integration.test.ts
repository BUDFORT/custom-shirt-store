import test from "node:test";
import assert from "node:assert/strict";
import { isolatedTestDatabaseUrl, createTestPrisma } from "./helpers/test-database.ts";
import { createPaymentReconciliationService } from "../lib/payments/stripe/reconciliation-service.ts";
import { hashCheckoutIntentSnapshot, newCheckoutIntentIdentity, type CheckoutIntentSnapshotV1 } from "../lib/payments/stripe/checkout-intent.ts";
import type { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import type { VerifiedStripeCheckout } from "../lib/payments/stripe/webhook-types.ts";

let testUrl: string | null = null;
try { testUrl = isolatedTestDatabaseUrl(); } catch (error) { if (process.env.RUN_DATABASE_TESTS === "1") throw error; }

test("simultaneous webhook delivery creates one payment and order and decrements inventory once", { skip: !testUrl }, async () => {
  const prisma = createTestPrisma(testUrl!) as PrismaClient;
  const token = Date.now().toString();
  const createdOrderIds: string[] = [];
  let intentId = "";
  let originalQuantity = 0;
  try {
    const variant = await prisma.productVariant.findFirst({ where: { inventory: { quantity: { gte: 2 } } }, select: { id: true, sku: true, priceCents: true, color: true, size: true, product: { select: { id: true, name: true } }, inventory: { select: { quantity: true } } } });
    assert.ok(variant?.inventory);
    originalQuantity = variant.inventory.quantity;
    const paidAt = new Date();
    const sessionId = `cs_test_reconcile_${token}`;
    const paymentIntentId = `pi_reconcile_${token}`;
    const snapshot: CheckoutIntentSnapshotV1 = {
      schemaVersion: 1,
      customer: { email: "integration@example.com", firstName: "Integration", lastName: "Test" },
      shippingAddress: { recipient: "Integration Test", line1: "1 Test", city: "Test", region: "NY", postalCode: "10001", countryCode: "US" },
      billingAddress: { recipient: "Integration Test", line1: "1 Test", city: "Test", region: "NY", postalCode: "10001", countryCode: "US" },
      items: [{ lineKey: JSON.stringify([variant.id, null]), productId: variant.product.id, variantId: variant.id, sku: variant.sku, productName: variant.product.name, variantDescription: `${variant.color} / ${variant.size}`, quantity: 1, unitPriceCents: variant.priceCents, lineTotalCents: variant.priceCents }],
      pricing: { currency: "USD", subtotalCents: variant.priceCents, discountCents: 0, shippingCents: 0, taxCents: 0, totalCents: variant.priceCents, shippingServiceId: "sandbox-standard" },
      validatedAt: paidAt.toISOString(),
    };
    const hash = hashCheckoutIntentSnapshot(snapshot);
    const identity = newCheckoutIntentIdentity(hash);
    intentId = identity.id;
    await prisma.checkoutIntent.create({ data: { id: intentId, status: "SESSION_CREATED", source: "STOREFRONT", snapshotVersion: 1, snapshot: snapshot as unknown as Prisma.InputJsonValue, snapshotHash: hash, customerEmail: snapshot.customer.email, currency: "USD", subtotalCents: variant.priceCents, totalCents: variant.priceCents, correlationId: identity.correlationId, idempotencyKeyHash: identity.idempotencyKeyHash, stripeCheckoutSessionId: sessionId, expiresAt: new Date(paidAt.getTime() + 1_800_000) } });
    const input: VerifiedStripeCheckout = { checkoutIntentId: intentId, customerId: null, cartId: null, cartRevision: null, snapshotVersion: 1, snapshotHash: hash, correlationId: identity.correlationId, stripeEventId: `evt_reconcile_${token}`, stripeCheckoutSessionId: sessionId, stripePaymentIntentId: paymentIntentId, eventType: "checkout.session.completed", currency: "USD", customer: { email: snapshot.customer.email, name: "Integration Test" }, shippingAddress: snapshot.shippingAddress, billingAddress: snapshot.billingAddress, items: snapshot.items.map((line) => ({ productId: line.productId, variantId: line.variantId, sku: line.sku, productName: line.productName, variantDescription: line.variantDescription, unitPriceCents: line.unitPriceCents, quantity: line.quantity, lineTotalCents: line.lineTotalCents })), subtotalCents: variant.priceCents, discountCents: 0, shippingCents: 0, taxCents: 0, totalCents: variant.priceCents, paidAt, providerCreatedAt: paidAt, intentMetadata: { checkoutIntentId: intentId, snapshotHash: hash, snapshotVersion: 1, correlationId: identity.correlationId } };
    const service = createPaymentReconciliationService(prisma);
    const results = await Promise.all([service.processVerifiedPayment(input), service.processVerifiedPayment(input)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), ["duplicate", "processed"]);
    const payment = await prisma.paymentRecord.findUniqueOrThrow({ where: { checkoutIntentId: intentId }, include: { order: true } });
    assert.equal(payment.status, "ORDER_CREATED");
    assert.ok(payment.order);
    createdOrderIds.push(payment.order.id);
    assert.equal(await prisma.paymentRecord.count({ where: { stripePaymentIntentId: paymentIntentId } }), 1);
    assert.equal((await prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variant.id } })).quantity, originalQuantity - 1);
    assert.equal(await prisma.order.count({ where: { paymentRecordId: payment.id } }), 1);
  } finally {
    for (const orderId of createdOrderIds) {
      const order = await prisma.order.findUnique({ where: { id: orderId }, select: { shippingAddressId: true, billingAddressId: true, items: { select: { productVariantId: true, quantity: true } } } });
      if (order) await prisma.$transaction(async (tx) => {
        await tx.paymentEvent.deleteMany({ where: { orderId } });
        await tx.orderItem.deleteMany({ where: { orderId } });
        for (const item of order.items) await tx.inventory.update({ where: { productVariantId: item.productVariantId }, data: { quantity: { increment: item.quantity } } });
        await tx.order.delete({ where: { id: orderId } });
        await tx.address.deleteMany({ where: { id: { in: [order.shippingAddressId, ...(order.billingAddressId ? [order.billingAddressId] : [])] } } });
      });
    }
    if (intentId) {
      await prisma.paymentEvent.deleteMany({ where: { checkoutIntentId: intentId } });
      await prisma.paymentRecord.deleteMany({ where: { checkoutIntentId: intentId } });
      await prisma.checkoutIntent.deleteMany({ where: { id: intentId } });
    }
    await prisma.$disconnect();
  }
});
