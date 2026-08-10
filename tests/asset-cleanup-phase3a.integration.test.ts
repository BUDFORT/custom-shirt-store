import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { isolatedTestDatabaseUrl, createTestPrisma } from "./helpers/test-database.ts";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { assetLifecycleConfig } from "../lib/designs/lifecycle-config.ts";
import { acquireAssetCleanupClaim, releaseAssetCleanupClaim, runAssetCleanup } from "../lib/designs/cleanup.ts";
import { createAssetEligibilityService } from "../lib/designs/eligibility.ts";
import { saveDesignTransaction } from "../lib/designs/save.ts";

let testUrl: string | null = null;
try { testUrl = isolatedTestDatabaseUrl(); } catch (error) { if (process.env.RUN_DATABASE_TESTS === "1") throw error; }
const now = new Date("2026-08-10T12:00:00.000Z");
const token = () => `cleanup_${Date.now()}_${Math.random().toString(16).slice(2)}`;
const config = () => assetLifecycleConfig({ ASSET_CLEANUP: "dry_run", ASSET_RECONCILIATION: "dry_run", ASSET_LEGACY_ADMIN_DEPENDENCY: "cutover", ASSET_READY_UNUSED_GRACE_DAYS: "1", ASSET_CLEANUP_CLAIM_TIMEOUT_MINUTES: "1" });

async function eligibleAsset(db: PrismaClient) {
  const id = token(), bytes = Buffer.from(id);
  return db.uploadedAsset.create({ data: { storageKey: `quarantine/${"a".repeat(64)}/${id}.png`, fileName: "fixture.png", contentType: "image/png", byteSize: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), ownerKeyHash: "a".repeat(64), status: "READY", verifiedAt: new Date(now.getTime() - 2 * 86_400_000) }, select: { id: true, storageKey: true, sha256: true, contentType: true, byteSize: true } });
}
async function run(db: PrismaClient) { return db.assetCleanupRun.create({ data: { mode: "DRY_RUN", batchSize: 1 }, select: { id: true } }); }

test("real PostgreSQL claim ownership, stale reclaim, and harmless repeat release", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient;
  try {
    const asset = await eligibleAsset(db), firstRun = await run(db), secondRun = await run(db), cfg = config();
    const first = await acquireAssetCleanupClaim(db, { assetId: asset.id, runId: firstRun.id, now, config: cfg });
    assert.equal(first.claimed, true);
    assert.equal((await acquireAssetCleanupClaim(db, { assetId: asset.id, runId: secondRun.id, now, config: cfg })).claimed, false);
    assert.equal(await releaseAssetCleanupClaim(db, { assetId: asset.id, runId: secondRun.id, claimId: first.claimId!, reason: "WRONG_RUN" }), false);
    assert.equal(await releaseAssetCleanupClaim(db, { assetId: asset.id, runId: firstRun.id, claimId: "wrong-token", reason: "WRONG_TOKEN" }), false);
    const staleAt = new Date(now.getTime() + 2 * 60_000), second = await acquireAssetCleanupClaim(db, { assetId: asset.id, runId: secondRun.id, now: staleAt, config: cfg });
    assert.equal(second.claimed, true); assert.equal(second.reclaimed, true);
    assert.equal(await releaseAssetCleanupClaim(db, { assetId: asset.id, runId: firstRun.id, claimId: first.claimId!, reason: "STALE" }), false);
    assert.equal(await releaseAssetCleanupClaim(db, { assetId: asset.id, runId: secondRun.id, claimId: second.claimId!, reason: "COMPLETE" }), true);
    assert.equal(await releaseAssetCleanupClaim(db, { assetId: asset.id, runId: secondRun.id, claimId: second.claimId!, reason: "REPEAT" }), false);
    assert.equal(await db.assetLifecycleEvent.count({ where: { assetId: asset.id, type: "CLAIM_RECLAIMED" } }), 1);
    assert.deepEqual(await db.uploadedAsset.findUniqueOrThrow({ where: { id: asset.id }, select: { storageKey: true, sha256: true, contentType: true, byteSize: true, cleanupState: true } }), { storageKey: asset.storageKey, sha256: asset.sha256, contentType: asset.contentType, byteSize: asset.byteSize, cleanupState: "NONE" });
  } finally { await db.$disconnect(); }
});

test("two dry-run workers converge without destructive source mutation across five races", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient;
  try { for (let index = 0; index < 5; index++) {
    const asset = await eligibleAsset(db), left = await run(db), right = await run(db), cfg = config();
    const [a, b] = await Promise.all([acquireAssetCleanupClaim(db, { assetId: asset.id, runId: left.id, now, config: cfg }), acquireAssetCleanupClaim(db, { assetId: asset.id, runId: right.id, now, config: cfg })]);
    assert.equal(Number(a.claimed) + Number(b.claimed), 1);
    const winner = a.claimed ? [a, left] as const : [b, right] as const;
    assert.equal(await releaseAssetCleanupClaim(db, { assetId: asset.id, runId: winner[1].id, claimId: winner[0].claimId!, reason: "RACE_COMPLETE" }), true);
    assert.deepEqual(await db.uploadedAsset.findUniqueOrThrow({ where: { id: asset.id }, select: { storageKey: true, sha256: true, contentType: true, byteSize: true, cleanupState: true } }), { storageKey: asset.storageKey, sha256: asset.sha256, contentType: asset.contentType, byteSize: asset.byteSize, cleanupState: "NONE" });
  }} finally { await db.$disconnect(); }
});

test("design-save and ProductionArtifact races revalidate, block, and release without deletion", { skip: !testUrl }, async () => {
  const db = createTestPrisma(testUrl!) as PrismaClient;
  try {
    const variant = await db.productVariant.findFirstOrThrow({ where: { status: "ACTIVE", product: { status: "ACTIVE", customizationEligible: true } }, select: { id: true, productId: true, sku: true, priceCents: true } });
    const cfg = config(), evaluate = createAssetEligibilityService(db, cfg);
    const designAsset = await eligibleAsset(db), designRun = await run(db), claim = await acquireAssetCleanupClaim(db, { assetId: designAsset.id, runId: designRun.id, now, config: cfg }); assert.equal(claim.claimed, true);
    await saveDesignTransaction(db, { productId: variant.productId, variantId: variant.id, views: { front: { layers: [{ assetId: designAsset.id, x: 10, y: 10, width: 20, height: 20 }] }, back: { layers: [] } } }, "a".repeat(64));
    assert.equal((await evaluate(designAsset.id, now)).reason, "BLOCKED_BY_DESIGN");
    assert.equal(await releaseAssetCleanupClaim(db, { assetId: designAsset.id, runId: designRun.id, claimId: claim.claimId!, reason: "BLOCKED_BY_DESIGN" }), true);
    const artifactAsset = await eligibleAsset(db), artifactRun = await run(db), artifactClaim = await acquireAssetCleanupClaim(db, { assetId: artifactAsset.id, runId: artifactRun.id, now, config: cfg }); assert.equal(artifactClaim.claimed, true);
    const address = await db.address.create({ data: { recipient: "Fixture", line1: "1 Test", city: "Test", region: "NY", postalCode: "10001", countryCode: "US" } });
    const order = await db.order.create({ data: { orderNumber: `TF-${token()}`.toUpperCase(), email: "fixture@example.test", status: "PAID", currency: "USD", subtotalCents: variant.priceCents, totalCents: variant.priceCents, shippingAddressId: address.id } });
    const item = await db.orderItem.create({ data: { orderId: order.id, productId: variant.productId, productVariantId: variant.id, skuSnapshot: variant.sku, productNameSnapshot: "Fixture", variantDescriptionSnapshot: "Fixture", unitPriceCents: variant.priceCents, quantity: 1, lineTotalCents: variant.priceCents } });
    await db.productionArtifact.create({ data: { orderItemId: item.id, kind: "SOURCE_COPY", logicalKey: token(), sourceAssetId: artifactAsset.id, designSnapshotHash: createHash("sha256").update(token()).digest("hex"), storageKey: `orders/${token()}`, fileName: "fixture.png", contentType: "image/png", sha256: createHash("sha256").update(token()).digest("hex"), status: "PENDING" } });
    assert.equal((await evaluate(artifactAsset.id, now)).reason, "BLOCKED_BY_NONREADY_PRODUCTION_ARTIFACT");
    assert.equal(await releaseAssetCleanupClaim(db, { assetId: artifactAsset.id, runId: artifactRun.id, claimId: artifactClaim.claimId!, reason: "BLOCKED_BY_NONREADY_PRODUCTION_ARTIFACT" }), true);
    const report = await runAssetCleanup(db, { mode: "dry_run", batchSize: 1, now });
    assert.ok(report.runId); assert.equal(typeof report.blockedReasonCounts, "object");
  } finally { await db.$disconnect(); }
});
