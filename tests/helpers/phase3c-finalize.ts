import "server-only";
import { prisma } from "../../lib/prisma.ts";
import { designAssetStorage } from "../../lib/designs/storage/index.ts";
import { createProductionArtifactIntegrityManifest } from "../../lib/production-artifacts/integrity-manifest.ts";
import { evaluatePaidArtifactCoverage } from "../../lib/designs/paid-artifact-coverage.ts";

const targetDatabase = "customshirtstore_phase3c_cross_test";
const databaseUrl = process.env.DATABASE_URL;
if (process.env.RUN_DATABASE_TESTS !== "1" || !databaseUrl || new URL(databaseUrl).pathname.replace(/^\//, "") !== targetDatabase) {
  throw new Error("Phase 3C finalization is restricted to the retained isolated database.");
}

const artifact = await prisma.productionArtifact.findFirst({
  where: { id: { startsWith: "cross_artifact_" }, status: "READY" },
  select: { id: true, storageKey: true, sha256: true, contentType: true, byteSize: true, sourceAssetId: true, orderItemId: true, orderItem: { select: { orderId: true, productId: true, productVariantId: true, designId: true, designVersion: true, designSnapshot: true, skuSnapshot: true, productNameSnapshot: true, variantDescriptionSnapshot: true, unitPriceCents: true } } },
});
if (!artifact || !artifact.sourceAssetId || !artifact.orderItem.designId || artifact.orderItem.designVersion === null) throw new Error("Retained paid customized fixture was not found.");

const storage = designAssetStorage();
const source = await prisma.uploadedAsset.findUniqueOrThrow({ where: { id: artifact.sourceAssetId }, select: { storageKey: true } });
const originalManifest = await createProductionArtifactIntegrityManifest(prisma, storage, artifact.orderItem.orderId);
const originalCoverage = await evaluatePaidArtifactCoverage(prisma, artifact.sourceAssetId);
if (originalManifest.length !== 1 || originalManifest[0]?.status !== "READY" || originalCoverage.outcome !== "COVERED") throw new Error("Retained fixture no longer has a valid paid artifact.");

const negativeItemId = "cross_negative_item_82873744334e40b2";
const negativeArtifactId = "cross_negative_artifact_82873744334e40b2";
const negativeKey = `orders/${artifact.orderItem.orderId}/items/${negativeItemId}/artifacts/${negativeArtifactId}/${artifact.sha256}.png`;
const negativeBytes = Buffer.from("phase3c-negative-integrity-fixture", "utf8");
try {
  await prisma.$transaction(async (tx) => {
    await tx.orderItem.create({ data: {
      id: negativeItemId, orderId: artifact.orderItem.orderId, productId: artifact.orderItem.productId, productVariantId: artifact.orderItem.productVariantId,
      designId: artifact.orderItem.designId, designVersion: artifact.orderItem.designVersion, designSnapshot: artifact.orderItem.designSnapshot ?? undefined,
      skuSnapshot: artifact.orderItem.skuSnapshot, productNameSnapshot: artifact.orderItem.productNameSnapshot,
      variantDescriptionSnapshot: artifact.orderItem.variantDescriptionSnapshot, unitPriceCents: artifact.orderItem.unitPriceCents, quantity: 1, lineTotalCents: artifact.orderItem.unitPriceCents,
    } });
    await tx.orderItemAssetReference.create({ data: { orderItemId: negativeItemId, sourceAssetId: artifact.sourceAssetId!, sha256: artifact.sha256, sourceDesignId: artifact.orderItem.designId!, sourceDesignVersion: artifact.orderItem.designVersion!, designSnapshotHash: artifact.sha256, logicalKey: "negative-integrity" } });
    await tx.productionArtifact.create({ data: { id: negativeArtifactId, orderItemId: negativeItemId, kind: "SOURCE_COPY", logicalKey: "negative-integrity", sourceAssetId: artifact.sourceAssetId, sourceDesignId: artifact.orderItem.designId, sourceDesignVersion: artifact.orderItem.designVersion, designSnapshotHash: artifact.sha256, storageKey: negativeKey, fileName: "negative.png", contentType: artifact.contentType, byteSize: artifact.byteSize, sha256: artifact.sha256, status: "READY", verifiedAt: new Date() } });
  });
  await storage.write(negativeKey, { bytes: negativeBytes, contentType: artifact.contentType });
  const negativeManifest = await createProductionArtifactIntegrityManifest(prisma, storage, artifact.orderItem.orderId);
  if (negativeManifest.find((entry) => entry.artifactId === negativeArtifactId)?.status !== "MISMATCH") throw new Error("Negative integrity mismatch was not detected.");
} finally {
  await storage.remove(negativeKey).catch(() => undefined);
  await prisma.productionArtifact.deleteMany({ where: { id: negativeArtifactId } });
  await prisma.orderItem.deleteMany({ where: { id: negativeItemId } });
}

const sourceAbsent = (await storage.head(source.storageKey)) === null;
const independentManifest = await createProductionArtifactIntegrityManifest(prisma, storage, artifact.orderItem.orderId);
if (!sourceAbsent || independentManifest.length !== 1 || independentManifest[0]?.status !== "READY") throw new Error("The paid artifact independence proof failed.");

const intentId = "cross_checkout_intent_82873744334e40b2";
const paymentId = "cross_payment_record_82873744334e40b2";
const eventId = "cross_payment_event_82873744334e40b2";
await prisma.$transaction(async (tx) => {
  await tx.checkoutIntent.upsert({ where: { id: intentId }, update: {}, create: { id: intentId, status: "PAYMENT_RECEIVED", snapshotVersion: 1, snapshot: { fixture: "phase3c" }, snapshotHash: artifact.sha256, customerEmail: "phase3c@example.test", currency: "USD", subtotalCents: artifact.orderItem.unitPriceCents, totalCents: artifact.orderItem.unitPriceCents, correlationId: "phase3c-cross-correlation-82873744334e40b2", idempotencyKeyHash: "phase3c-cross-idempotency-82873744334e40b2", stripeCheckoutSessionId: "cs_test_phase3c_82873744334e40b2", expiresAt: new Date(Date.now() + 60_000) } });
  await tx.paymentRecord.upsert({ where: { id: paymentId }, update: {}, create: { id: paymentId, checkoutIntentId: intentId, status: "ORDER_CREATED", stripePaymentIntentId: "pi_test_phase3c_82873744334e40b2", currency: "USD", amountPaidCents: artifact.orderItem.unitPriceCents, customerEmail: "phase3c@example.test", paidAt: new Date(), verifiedAt: new Date() } });
  await tx.order.update({ where: { id: artifact.orderItem.orderId }, data: { paymentRecordId: paymentId } });
  await tx.paymentEvent.upsert({ where: { id: eventId }, update: {}, create: { id: eventId, stripeEventId: "evt_test_phase3c_82873744334e40b2", stripeCheckoutSessionId: "cs_test_phase3c_82873744334e40b2", eventType: "checkout.session.completed", orderId: artifact.orderItem.orderId, checkoutIntentId: intentId, paymentRecordId: paymentId, outcome: "PROCESSED", processedAt: new Date() } });
});
const truth = await prisma.order.findUniqueOrThrow({ where: { id: artifact.orderItem.orderId }, select: { status: true, paymentRecord: { select: { status: true, checkoutIntent: { select: { id: true } } } }, paymentEvent: { select: { outcome: true } } } });
if (truth.status !== "PAID" || truth.paymentRecord?.status !== "ORDER_CREATED" || truth.paymentRecord.checkoutIntent.id !== intentId || truth.paymentEvent?.outcome !== "PROCESSED") throw new Error("Payment/order truth graph is incoherent.");

await storage.remove(artifact.storageKey);
const removed = (await storage.head(artifact.storageKey)) === null;
if (!removed) throw new Error("Synthetic R2 artifact teardown did not complete.");
process.stdout.write(JSON.stringify({ negativeIntegrity: "PASS", sourceIndependence: "PASS", consistency: "PASS", paymentTruth: "PASS", r2Teardown: "PASS" }));
