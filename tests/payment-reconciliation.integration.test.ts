import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { isolatedTestDatabaseUrl, createTestPrisma } from "./helpers/test-database.ts";
import { buildAuthorizedCheckoutSnapshot, hashAuthorizedCheckoutSnapshot } from "../lib/payments/stripe/checkout-intent.ts";
import { createPaymentReconciliationService } from "../lib/payments/stripe/reconciliation-service.ts";
import { createWebhookService } from "../lib/payments/stripe/webhook-service.ts";
import { createCheckoutConfirmationRecoveryService } from "../lib/checkout/confirmation-recovery.ts";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import type { VerifiedCheckoutFacts } from "../lib/payments/stripe/webhook-types.ts";

let testUrl: string | null = null; try { testUrl = isolatedTestDatabaseUrl(); } catch (error) { if (process.env.RUN_DATABASE_TESTS === "1") throw error; }
const addr = { recipient: "Integration Buyer", line1: "1 Test Way", city: "Brooklyn", region: "NY", postalCode: "11201", countryCode: "US" };

async function fixture(db: PrismaClient, customer = false) {
  const token = `recon_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const variant = await db.productVariant.findFirstOrThrow({ where: { status: "ACTIVE", product: { status: "ACTIVE" }, inventory: { quantity: { gte: 2 } } }, select: { id: true, productId: true, sku: true, priceCents: true, color: true, size: true, inventory: { select: { quantity: true } } } });
  const owner = customer ? await db.customer.create({ data: { email: `${token}@example.test`, firstName: "Integration", lastName: "Buyer" } }) : null;
  const authorized = buildAuthorizedCheckoutSnapshot({ cartId: token, cartRevision: 1, customerId: owner?.id ?? null, items: [{ lineId: token, productId: variant.productId, variantId: variant.id, designId: null, quantity: 2, unitPrice: { amountCents: variant.priceCents, currency: "USD" }, sku: variant.sku, productName: "Authorized product", color: variant.color, size: variant.size }] as never, designs: new Map(), authorizedAt: new Date().toISOString() });
  const snapshotHash = hashAuthorizedCheckoutSnapshot(authorized), intent = await db.checkoutIntent.create({ data: { id: `ci_${token}`, status: "SESSION_CREATED", source: "STOREFRONT", snapshotVersion: 0, snapshot: authorized as never, snapshotHash, purchaseFingerprint: authorized.purchaseFingerprint, cartId: authorized.cartId, customerId: owner?.id, customerEmail: "", currency: "USD", subtotalCents: authorized.merchandiseSubtotalCents, totalCents: authorized.merchandiseSubtotalCents, correlationId: `corr_${token}`, idempotencyKeyHash: createHash("sha256").update(token).digest("hex"), stripeCheckoutSessionId: `cs_${token}`, expiresAt: new Date(Date.now() + 60_000) } });
  const verified: VerifiedCheckoutFacts = { checkoutIntentId: intent.id, customerId: owner?.id ?? null, cartId: authorized.cartId, cartRevision: null, snapshotHash, correlationId: intent.correlationId, stripeEventId: `evt_${token}`, stripeCheckoutSessionId: `cs_${token}`, stripePaymentIntentId: `pi_${token}`, eventType: "checkout.session.completed", currency: "USD", customer: { email: `${token}@buyer.test`, name: "Verified Buyer", phone: "+15555550100" }, shippingAddress: addr, billingAddress: addr, items: [], merchandiseSubtotalCents: authorized.merchandiseSubtotalCents, subtotalCents: authorized.merchandiseSubtotalCents, discountCents: 0, shippingCents: 0, taxCents: 0, totalCents: authorized.merchandiseSubtotalCents, paidAt: new Date(), intentMetadata: { checkoutIntentId: intent.id, snapshotHash, correlationId: intent.correlationId } };
  return { token, variant, owner, intent, authorized, verified };
}
async function cleanup(db: PrismaClient, f: Awaited<ReturnType<typeof fixture>>) {
  await db.paymentEvent.deleteMany({ where: { checkoutIntentId: f.intent.id } });
  const orders = await db.order.findMany({ where: { paymentRecord: { checkoutIntentId: f.intent.id } }, select: { id: true, shippingAddressId: true, billingAddressId: true } });
  const orderIds = orders.map((order) => order.id);
  if (orderIds.length) {
    const orderItems = await db.orderItem.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } });
    const orderItemIds = orderItems.map((item) => item.id);
    if (orderItemIds.length) {
      await db.productionArtifact.deleteMany({ where: { orderItemId: { in: orderItemIds } } });
      await db.orderItemAssetReference.deleteMany({ where: { orderItemId: { in: orderItemIds } } });
      await db.orderItem.deleteMany({ where: { id: { in: orderItemIds } } });
    }
  }
  await db.order.deleteMany({ where: { id: { in: orderIds } } });
  await db.address.deleteMany({ where: { id: { in: orders.flatMap((o) => [o.shippingAddressId, o.billingAddressId].filter(Boolean) as string[]) } } });
  await db.paymentRecord.deleteMany({ where: { checkoutIntentId: f.intent.id } }); await db.checkoutIntent.delete({ where: { id: f.intent.id } });
  if (f.owner) await db.customer.delete({ where: { id: f.owner.id } });
}

function serviceBoundaries(db: PrismaClient, verified: VerifiedCheckoutFacts, customerId: string | null) {
  const reconciliation = createPaymentReconciliationService(db);
  const webhook = createWebhookService({
    verify: () => ({ id: verified.stripeEventId, type: "checkout.session.completed" }) as never,
    retrieveVerifiedCheckout: async () => verified,
  }, reconciliation);
  const confirmation = createCheckoutConfirmationRecoveryService({
    database: db,
    verifier: { retrieveVerifiedCheckout: async () => verified },
    reconciliation,
    currentCustomer: async () => customerId ? { id: customerId, email: "integration@example.test" } : null,
  });
  return { webhook, confirmation };
}

async function assertOneCommittedOrder(db: PrismaClient, f: Awaited<ReturnType<typeof fixture>>, before: number) {
  const order = await db.order.findFirstOrThrow({ where: { paymentRecord: { checkoutIntentId: f.intent.id } }, include: { paymentRecord: true } });
  assert.equal(await db.order.count({ where: { paymentRecord: { checkoutIntentId: f.intent.id } } }), 1);
  assert.equal(await db.paymentRecord.count({ where: { checkoutIntentId: f.intent.id } }), 1);
  assert.equal((await db.inventory.findUniqueOrThrow({ where: { productVariantId: f.variant.id } })).quantity, before - 2);
  assert.equal((await db.checkoutIntent.findUniqueOrThrow({ where: { id: f.intent.id } })).status, "ORDER_CREATED");
  assert.equal(order.paymentRecord!.status, "ORDER_CREATED");
  return order;
}

test("real PostgreSQL reconciliation creates one durable order and decrements inventory once", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient, f = await fixture(db, true), before = f.variant.inventory!.quantity;
  try { const service = createPaymentReconciliationService(db), first = await service.processVerifiedPayment(f.verified), second = await service.processVerifiedPayment(f.verified);
    assert.equal(first.status, "processed"); assert.equal(second.status, "duplicate");
    assert.equal(await db.paymentRecord.count({ where: { checkoutIntentId: f.intent.id } }), 1); assert.equal(await db.order.count({ where: { paymentRecord: { checkoutIntentId: f.intent.id } } }), 1);
    const order = await db.order.findFirstOrThrow({ where: { paymentRecord: { checkoutIntentId: f.intent.id } }, include: { items: true, paymentRecord: true } });
    assert.equal(order.customerId, f.owner!.id); assert.equal(order.paymentRecord?.status, "ORDER_CREATED"); assert.deepEqual(order.items.map((i) => [i.productVariantId, i.quantity, i.unitPriceCents, i.productNameSnapshot]), [[f.variant.id, 2, f.variant.priceCents, "Authorized product"]]);
    assert.equal((await db.inventory.findUniqueOrThrow({ where: { productVariantId: f.variant.id } })).quantity, before - 2);
  } finally { await db.inventory.update({ where: { productVariantId: f.variant.id }, data: { quantity: before } }); await cleanup(db, f); await db.$disconnect(); }
});

test("deterministic amount mismatch persists REVIEW_REQUIRED without order or inventory effects", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient, f = await fixture(db), before = f.variant.inventory!.quantity;
  try { const result = await createPaymentReconciliationService(db).processVerifiedPayment({ ...f.verified, totalCents: f.verified.totalCents + 1 }); assert.equal(result.status, "review_required"); assert.equal(await db.order.count({ where: { paymentRecord: { checkoutIntentId: f.intent.id } } }), 0); assert.equal((await db.paymentRecord.findUniqueOrThrow({ where: { checkoutIntentId: f.intent.id } })).status, "REVIEW_REQUIRED"); assert.equal((await db.inventory.findUniqueOrThrow({ where: { productVariantId: f.variant.id } })).quantity, before); } finally { await cleanup(db, f); await db.$disconnect(); }
});

test("five concurrent PostgreSQL reconciliations converge on one durable order and never regress ORDER_CREATED", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient, f = await fixture(db), before = f.variant.inventory!.quantity;
  try { const service = createPaymentReconciliationService(db), results = await Promise.all(Array.from({ length: 5 }, () => service.processVerifiedPayment(f.verified)));
    assert.equal(results.some((result) => result.status === "processed"), true); assert.equal(await db.order.count({ where: { paymentRecord: { checkoutIntentId: f.intent.id } } }), 1); assert.equal(await db.paymentRecord.count({ where: { checkoutIntentId: f.intent.id } }), 1); assert.equal((await db.inventory.findUniqueOrThrow({ where: { productVariantId: f.variant.id } })).quantity, before - 2); assert.equal((await db.checkoutIntent.findUniqueOrThrow({ where: { id: f.intent.id } })).status, "ORDER_CREATED");
  } finally { await db.inventory.update({ where: { productVariantId: f.variant.id }, data: { quantity: before } }); await cleanup(db, f); await db.$disconnect(); }
});

test("guest reconciliation retains verified contact facts without local customer ownership", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient, f = await fixture(db);
  try { await createPaymentReconciliationService(db).processVerifiedPayment(f.verified); const order = await db.order.findFirstOrThrow({ where: { paymentRecord: { checkoutIntentId: f.intent.id } }, include: { shippingAddress: true } }); assert.equal(order.customerId, null); assert.equal(order.email, f.verified.customer.email); assert.equal(order.customerName, f.verified.customer.name); assert.equal(order.shippingAddress.city, addr.city); } finally { await db.inventory.update({ where: { productVariantId: f.variant.id }, data: { quantity: f.variant.inventory!.quantity } }); await cleanup(db, f); await db.$disconnect(); }
});

test("webhook followed by confirmation recovery converges on the committed order", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient, f = await fixture(db, true), before = f.variant.inventory!.quantity;
  try {
    const { webhook, confirmation } = serviceBoundaries(db, f.verified, f.owner!.id);
    const webhookResult = await webhook.handle("signed payload", "signature");
    assert.equal(webhookResult.status, "processed");
    const first = await assertOneCommittedOrder(db, f, before);
    const recovered = await confirmation.confirm(f.verified.stripeCheckoutSessionId);
    assert.equal(recovered.status, "ORDER_CONFIRMED");
    assert.equal(recovered.order.orderNumber, first.orderNumber);
    assert.equal((await assertOneCommittedOrder(db, f, before)).id, first.id);
  } finally { await db.inventory.update({ where: { productVariantId: f.variant.id }, data: { quantity: before } }); await cleanup(db, f); await db.$disconnect(); }
});

test("confirmation recovery followed by webhook converges on the committed order", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient, f = await fixture(db, true), before = f.variant.inventory!.quantity;
  try {
    const { webhook, confirmation } = serviceBoundaries(db, f.verified, f.owner!.id);
    const recovered = await confirmation.confirm(f.verified.stripeCheckoutSessionId);
    assert.equal(recovered.status, "ORDER_CONFIRMED");
    const first = await assertOneCommittedOrder(db, f, before);
    const webhookResult = await webhook.handle("signed payload", "signature");
    assert.equal(webhookResult.status, "duplicate");
    assert.equal(webhookResult.orderId, first.id);
    assert.equal((await assertOneCommittedOrder(db, f, before)).id, first.id);
  } finally { await db.inventory.update({ where: { productVariantId: f.variant.id }, data: { quantity: before } }); await cleanup(db, f); await db.$disconnect(); }
});

test("customized checkout persists its design and source-artifact claim exactly once, while unavailable artwork requires review", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient, f = await fixture(db, true), before = f.variant.inventory!.quantity, token = f.token;
  const originalMode = process.env.PRODUCTION_ARTIFACTS;
  process.env.PRODUCTION_ARTIFACTS = "shadow";
  let assetId: string | null = null, designId: string | null = null;
  try {
    const asset = await db.uploadedAsset.create({ data: { storageKey: `ready/${"a".repeat(64)}/${token}.png`, fileName: "source.png", contentType: "image/png", byteSize: 10, status: "READY", ownerKeyHash: "a".repeat(64), sha256: createHash("sha256").update(token).digest("hex"), verifiedAt: new Date() } });
    assetId = asset.id;
    const design = await db.design.create({ data: { productId: f.variant.productId, productVariantId: f.variant.id, status: "READY", configuration: { schemaVersion: 1, printSchemaVersion: 1, views: { front: { layers: [] }, back: { layers: [] } } } as never, ownerKeyHash: "a".repeat(64), designHash: createHash("sha256").update(`${token}:design`).digest("hex") } });
    designId = design.id;
    const authorized = buildAuthorizedCheckoutSnapshot({ cartId: `${token}_custom`, cartRevision: 1, customerId: f.owner!.id, items: [{ lineId: `${token}_custom`, productId: f.variant.productId, variantId: f.variant.id, designId: design.id, quantity: 2, unitPrice: { amountCents: f.variant.priceCents, currency: "USD" }, sku: f.variant.sku, productName: "Authorized product", color: f.variant.color, size: f.variant.size }] as never, designs: new Map([[design.id, { id: design.id, productId: f.variant.productId, productVariantId: f.variant.id, version: design.version, status: "READY", designHash: design.designHash!, configuration: design.configuration as never, assets: [{ id: asset.id, fileName: asset.fileName, contentType: asset.contentType, sha256: asset.sha256! }] }]]), authorizedAt: new Date().toISOString() });
    const snapshotHash = hashAuthorizedCheckoutSnapshot(authorized);
    await db.checkoutIntent.update({ where: { id: f.intent.id }, data: { snapshot: authorized as never, snapshotHash, purchaseFingerprint: authorized.purchaseFingerprint, cartId: authorized.cartId, customerId: f.owner!.id, subtotalCents: authorized.merchandiseSubtotalCents, totalCents: authorized.merchandiseSubtotalCents } });
    const verified = { ...f.verified, snapshotHash, cartId: authorized.cartId, merchandiseSubtotalCents: authorized.merchandiseSubtotalCents, subtotalCents: authorized.merchandiseSubtotalCents, totalCents: authorized.merchandiseSubtotalCents };
    const service = createPaymentReconciliationService(db), first = await service.processVerifiedPayment(verified), replay = await service.processVerifiedPayment(verified);
    assert.equal(first.status, "processed"); assert.equal(replay.status, "duplicate");
    const order = await assertOneCommittedOrder(db, f, before);
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: order.id }, include: { productionArtifacts: true } });
    assert.equal(item.designId, design.id); assert.equal(item.designVersion, design.version); assert.deepEqual(item.designSnapshot, authorized.lines[0].designSnapshot);
    assert.equal(item.productionArtifacts.length, 1); assert.equal(item.productionArtifacts[0].sourceAssetId, asset.id); assert.equal(item.productionArtifacts[0].sourceDesignId, design.id);
    await db.inventory.update({ where: { productVariantId: f.variant.id }, data: { quantity: before } });
    const invalid = await fixture(db, true); const invalidBefore = invalid.variant.inventory!.quantity;
    try {
      await db.checkoutIntent.update({ where: { id: invalid.intent.id }, data: { snapshot: authorized as never, snapshotHash, purchaseFingerprint: authorized.purchaseFingerprint, cartId: authorized.cartId, customerId: invalid.owner!.id, subtotalCents: authorized.merchandiseSubtotalCents, totalCents: authorized.merchandiseSubtotalCents } });
      await db.uploadedAsset.update({ where: { id: asset.id }, data: { status: "PENDING" } });
      const blocked = await createPaymentReconciliationService(db).processVerifiedPayment({ ...verified, checkoutIntentId: invalid.intent.id, stripeCheckoutSessionId: invalid.verified.stripeCheckoutSessionId, stripePaymentIntentId: invalid.verified.stripePaymentIntentId, stripeEventId: invalid.verified.stripeEventId, correlationId: invalid.intent.correlationId, intentMetadata: { checkoutIntentId: invalid.intent.id, snapshotHash, correlationId: invalid.intent.correlationId } });
      assert.equal(blocked.status, "review_required"); assert.equal(await db.order.count({ where: { paymentRecord: { checkoutIntentId: invalid.intent.id } } }), 0); assert.equal((await db.inventory.findUniqueOrThrow({ where: { productVariantId: invalid.variant.id } })).quantity, invalidBefore);
    } finally { await cleanup(db, invalid); }
  } finally {
    process.env.PRODUCTION_ARTIFACTS = originalMode;
    try {
      await db.inventory.update({ where: { productVariantId: f.variant.id }, data: { quantity: before } });
      await cleanup(db, f);
    } finally {
      try {
        if (designId) await db.design.deleteMany({ where: { id: designId } });
      } finally {
        try {
          if (assetId) await db.uploadedAsset.deleteMany({ where: { id: assetId } });
        } finally {
          await db.$disconnect();
        }
      }
    }
  }
});
