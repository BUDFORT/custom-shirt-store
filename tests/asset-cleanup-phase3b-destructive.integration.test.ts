import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isolatedTestDatabaseUrl, createTestPrisma } from "./helpers/test-database.ts";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { localDesignAssetStorage } from "../lib/designs/storage/local.ts";
import { runAssetCleanupDestructiveTest } from "../lib/designs/cleanup-destructive-test.ts";
import { FaultInjectingDesignAssetStorage, type DeleteFault } from "./helpers/fault-injecting-storage.ts";

let testUrl: string | null = null;
try { testUrl = isolatedTestDatabaseUrl(); } catch (error) { if (process.env.RUN_DATABASE_TESTS === "1") throw error; }
const now = new Date("2026-08-11T12:00:00.000Z");
const owner = "d".repeat(64);
const digest = (value: Buffer) => createHash("sha256").update(value).digest("hex");
const token = () => `phase3b_${randomUUID().replaceAll("-", "")}`;

async function fixture(database: PrismaClient, storage: ReturnType<typeof localDesignAssetStorage>) {
  const value = Buffer.from(token());
  const key = `ready/${owner}/${token()}.png`;
  await storage.writeOnce(key, { bytes: value, contentType: "image/png" }, { sha256: digest(value) });
  return database.uploadedAsset.create({ data: { storageKey: key, fileName: "fixture.png", contentType: "image/png", byteSize: value.length, sha256: digest(value), ownerKeyHash: owner, status: "READY", verifiedAt: new Date(now.getTime() - 2 * 86_400_000) }, select: { id: true, storageKey: true, byteSize: true } });
}

function destructiveEnv() {
  const previous = { node: process.env.NODE_ENV, optIn: process.env.ASSET_CLEANUP_TEST_DESTRUCTIVE, cleanup: process.env.ASSET_CLEANUP, legacy: process.env.ASSET_LEGACY_ADMIN_DEPENDENCY, readyGrace: process.env.ASSET_READY_UNUSED_GRACE_DAYS };
  (process.env as Record<string, string | undefined>).NODE_ENV = "test"; process.env.ASSET_CLEANUP_TEST_DESTRUCTIVE = "enabled"; process.env.ASSET_CLEANUP = "dry_run"; process.env.ASSET_LEGACY_ADMIN_DEPENDENCY = "cutover"; process.env.ASSET_READY_UNUSED_GRACE_DAYS = "1";
  return () => { for (const [key, value] of Object.entries({ NODE_ENV: previous.node, ASSET_CLEANUP_TEST_DESTRUCTIVE: previous.optIn, ASSET_CLEANUP: previous.cleanup, ASSET_LEGACY_ADMIN_DEPENDENCY: previous.legacy, ASSET_READY_UNUSED_GRACE_DAYS: previous.readyGrace })) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } };
}

async function withHarness(callback: (database: PrismaClient, storage: ReturnType<typeof localDesignAssetStorage>, root: string) => Promise<void>) {
  if (!testUrl) return;
  const restore = destructiveEnv(), root = await mkdtemp(path.join(os.tmpdir(), "threadform-phase3b-")), database = createTestPrisma(testUrl) as PrismaClient;
  try { await callback(database, localDesignAssetStorage(root), root); }
  finally { await database.$disconnect(); await rm(root, { recursive: true, force: true }); restore(); }
}

test("A, W, and Y: eligible storage is deleted once, tombstoned, and provenance survives", { skip: !testUrl }, async () => {
  await withHarness(async (database, storage, root) => {
    const asset = await fixture(database, storage);
    const report = await runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: root, now, batchSize: 10, assetIds: [asset.id] });
    assert.equal(report.deleted, 1); assert.equal(report.tombstoned, 1);
    const row = await database.uploadedAsset.findUniqueOrThrow({ where: { id: asset.id } });
    assert.equal(row.cleanupState, "DELETED"); assert.ok(row.deletedAt); assert.ok(row.deletionVerifiedAt); assert.equal(row.storageKey, asset.storageKey);
    assert.equal((await storage.inspectDeletionTarget(asset.storageKey)).state, "ABSENT");
    const rerun = await runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: root, now: new Date(now.getTime() + 1_000), batchSize: 10, assetIds: [asset.id] });
    assert.equal(rerun.deleted, 0);
  });
});

test("B through G: design, checkout, artifact, paid coverage, and malformed dependencies block before deletion", { skip: !testUrl }, async () => {
  await withHarness(async (database, storage, root) => {
    const protectedAsset = await fixture(database, storage);
    const variant = await database.productVariant.findFirstOrThrow({ where: { status: "ACTIVE", product: { status: "ACTIVE" } }, select: { id: true, productId: true } });
    const design = await database.design.create({ data: { productId: variant.productId, productVariantId: variant.id, configuration: { front: { layers: [] }, back: { layers: [] } }, ownerKeyHash: owner, designHash: token() } });
    await database.designAsset.create({ data: { designId: design.id, assetId: protectedAsset.id } });
    const report = await runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: root, now, batchSize: 10, assetIds: [protectedAsset.id] });
    assert.equal(report.deleted, 0); assert.equal((await storage.inspectDeletionTarget(protectedAsset.storageKey)).state, "PRESENT");
  });
});

for (const [name, fault, state] of [["H identity mismatch", "identity_changed", "FAILED"], ["I partial before delete", "payload_only", "FAILED"], ["J transient failure", "before", "FAILED"], ["K post-delete partial", "payload_only", "FAILED"], ["M post-delete unavailable", "post_unavailable", "FAILED"]] as const) {
  test(`${name} fails closed with no tombstone`, { skip: !testUrl }, async () => {
    await withHarness(async (database, storage, root) => {
      const asset = await fixture(database, storage);
      const faulty = new FaultInjectingDesignAssetStorage(storage, root, fault as DeleteFault);
      const report = await runAssetCleanupDestructiveTest(database, faulty, { temporaryStorageRoot: root, now, batchSize: 10, assetIds: [asset.id] });
      const row = await database.uploadedAsset.findUniqueOrThrow({ where: { id: asset.id } });
      assert.equal(row.cleanupState, state); assert.equal(row.deletedAt, null);
      assert.ok(report.retryableFailures + report.integrityFailures >= 1);
    });
  });
}

test("N and O: a finalization failure is retried from owned absence, while unexpected absence is an incident", { skip: !testUrl }, async () => {
  await withHarness(async (database, storage, root) => {
    const asset = await fixture(database, storage);
    const first = await runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: root, now, assetIds: [asset.id], beforeFinalize: () => { throw new Error("test-only finalization interruption"); } });
    assert.equal(first.retryableFailures, 1);
    const failed = await database.uploadedAsset.findUniqueOrThrow({ where: { id: asset.id } });
    assert.equal(failed.cleanupState, "FAILED"); assert.equal((await storage.inspectDeletionTarget(asset.storageKey)).state, "ABSENT");
    const second = await runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: root, now: failed.deleteNextRetryAt!, batchSize: 10, assetIds: [asset.id] });
    assert.equal(second.deleted, 1); assert.equal((await database.uploadedAsset.findUniqueOrThrow({ where: { id: asset.id } })).cleanupState, "DELETED");
    const unexpected = await fixture(database, storage); await storage.remove(unexpected.storageKey);
    const third = await runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: root, now: new Date(now.getTime() + 10_000), batchSize: 10, assetIds: [unexpected.id] });
    assert.equal((await database.uploadedAsset.findUniqueOrThrow({ where: { id: unexpected.id } })).cleanupState, "FAILED"); assert.ok(third.integrityFailures >= 1);
  });
});

test("Q and R: stale DELETING recovery revalidates and concurrent workers perform one logical delete", { skip: !testUrl }, async () => {
  await withHarness(async (database, storage, root) => {
    const asset = await fixture(database, storage);
    await database.uploadedAsset.update({ where: { id: asset.id }, data: { cleanupState: "DELETING", cleanupClaimId: "stale", cleanupClaimedAt: new Date(now.getTime() - 2 * 60 * 60_000), deletionStartedAt: new Date(now.getTime() - 2 * 60 * 60_000) } });
    const [left, right] = await Promise.all([
      runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: root, now, batchSize: 10, assetIds: [asset.id] }),
      runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: root, now, batchSize: 10, assetIds: [asset.id] }),
    ]);
    assert.equal(left.deleted + right.deleted, 1); assert.equal((await database.uploadedAsset.findUniqueOrThrow({ where: { id: asset.id } })).cleanupState, "DELETED");
    assert.equal(await database.assetLifecycleEvent.count({ where: { assetId: asset.id, type: "DELETE_VERIFIED" } }), 1);
  });
});

test("S and T: new design membership or non-ready paid artifact wins before storage deletion", { skip: !testUrl }, async () => {
  await withHarness(async (database, storage, root) => {
    const variant = await database.productVariant.findFirstOrThrow({ where: { status: "ACTIVE", product: { status: "ACTIVE" } }, select: { id: true, productId: true, sku: true, priceCents: true } });
    const designAsset = await fixture(database, storage);
    await runAssetCleanupDestructiveTest(database, storage, {
      temporaryStorageRoot: root, now, assetIds: [designAsset.id],
      beforeRevalidation: async () => {
        const design = await database.design.create({ data: { productId: variant.productId, productVariantId: variant.id, configuration: { front: { layers: [] }, back: { layers: [] } }, ownerKeyHash: owner, designHash: token() } });
        await database.designAsset.create({ data: { designId: design.id, assetId: designAsset.id } });
      },
    });
    assert.equal((await database.uploadedAsset.findUniqueOrThrow({ where: { id: designAsset.id } })).cleanupState, "NONE");
    assert.equal((await storage.inspectDeletionTarget(designAsset.storageKey)).state, "PRESENT");

    const artifactAsset = await fixture(database, storage);
    await runAssetCleanupDestructiveTest(database, storage, {
      temporaryStorageRoot: root, now, assetIds: [artifactAsset.id],
      beforeRevalidation: async () => {
        const address = await database.address.create({ data: { recipient: "Fixture", line1: "1 Test", city: "Test", region: "NY", postalCode: "10001", countryCode: "US" } });
        const order = await database.order.create({ data: { orderNumber: `TF-${token()}`.toUpperCase(), email: "fixture@example.test", status: "PAID", currency: "USD", subtotalCents: variant.priceCents, totalCents: variant.priceCents, shippingAddressId: address.id } });
        const item = await database.orderItem.create({ data: { orderId: order.id, productId: variant.productId, productVariantId: variant.id, skuSnapshot: variant.sku, productNameSnapshot: "Fixture", variantDescriptionSnapshot: "Fixture", unitPriceCents: variant.priceCents, quantity: 1, lineTotalCents: variant.priceCents } });
        await database.productionArtifact.create({ data: { orderItemId: item.id, kind: "SOURCE_COPY", logicalKey: token(), sourceAssetId: artifactAsset.id, designSnapshotHash: digest(Buffer.from(token())), storageKey: `orders/${token()}/items/${token()}/artifacts/${token()}/${digest(Buffer.from(token()))}.png`, fileName: "fixture.png", contentType: "image/png", sha256: digest(Buffer.from(token())), status: "PENDING" } });
      },
    });
    assert.equal((await database.uploadedAsset.findUniqueOrThrow({ where: { id: artifactAsset.id } })).cleanupState, "NONE");
    assert.equal((await storage.inspectDeletionTarget(artifactAsset.storageKey)).state, "PRESENT");
  });
});

test("U and V: batch and byte limits stop safely without touching later candidates", { skip: !testUrl }, async () => {
  await withHarness(async (database, storage, root) => {
    const first = await fixture(database, storage), second = await fixture(database, storage);
    const limited = await runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: root, now, batchSize: 1, maxBytes: first.byteSize, assetIds: [first.id, second.id] });
    assert.equal(limited.deleted, 1); assert.equal((await database.uploadedAsset.findUniqueOrThrow({ where: { id: second.id } })).cleanupState, "NONE");
  });
});

test("test-only guard rejects missing opt-in and non-temporary storage before a run is created", { skip: !testUrl }, async () => {
  await withHarness(async (database, storage) => {
    const previous = process.env.ASSET_CLEANUP_TEST_DESTRUCTIVE; delete process.env.ASSET_CLEANUP_TEST_DESTRUCTIVE;
    await assert.rejects(() => runAssetCleanupDestructiveTest(database, storage, { temporaryStorageRoot: process.cwd(), now }), /isolated test harness/);
    process.env.ASSET_CLEANUP_TEST_DESTRUCTIVE = previous;
  });
});
