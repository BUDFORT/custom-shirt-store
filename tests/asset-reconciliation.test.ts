import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import type { DesignAssetStorage, StoredArtwork } from "../lib/designs/storage/contracts.ts";
import { inspectAssetStorage, createAssetReconciliationService } from "../lib/designs/reconciliation.ts";
import { assetLifecycleConfig } from "../lib/designs/lifecycle-config.ts";
import { finalAssetStorageKey } from "../lib/designs/lifecycle-keys.ts";

const bytes = Buffer.from("verified-artwork");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const ownerKeyHash = "a".repeat(64);
const pending = { id: "asset_1234567890", status: "PENDING" as const, storageKey: `quarantine/${ownerKeyHash}/${"b".repeat(16)}.png`, ownerKeyHash, contentType: "image/png", byteSize: bytes.length, sha256, expiresAt: new Date("2026-01-01") };
const ready = { ...pending, status: "READY" as const, storageKey: finalAssetStorageKey(pending), expiresAt: null };

function storage(entries: Record<string, StoredArtwork>): DesignAssetStorage {
  return { write: async () => {}, writeOnce: async () => "exists", move: async () => {}, remove: async () => { throw new Error("storage deletion must not run"); }, inspectDeletionTarget: async () => ({ state: "UNAVAILABLE", code: "STORAGE_UNAVAILABLE" }), deleteVerified: async () => ({ outcome: "UNAVAILABLE", componentsExpected: ["payload", "type", "sha256"], componentsRemoved: [] }), read: async (key) => { const value = entries[key]; if (!value) throw new Error("missing"); return value; }, head: async (key) => { const value = entries[key]; return value ? { contentType: value.contentType, byteSize: value.bytes.length, sha256: createHash("sha256").update(value.bytes).digest("hex") } : null; } };
}

test("storage inspection classifies exact repair, missing READY, and mismatches", async () => {
  const finalKey = finalAssetStorageKey(pending);
  assert.equal((await inspectAssetStorage(storage({ [finalKey]: { bytes, contentType: "image/png" } }), pending)).code, "PENDING_FINAL_MATCH_REPAIRABLE");
  assert.equal((await inspectAssetStorage(storage({}), ready)).code, "READY_OBJECT_MISSING");
  assert.equal((await inspectAssetStorage(storage({ [ready.storageKey]: { bytes: Buffer.from("wrong-artwork"), contentType: "image/png" } }), ready)).code, "READY_TYPE_SIZE_MISMATCH");
  const sameSizeWrong = Buffer.from("x".repeat(bytes.length));
  assert.equal((await inspectAssetStorage(storage({ [ready.storageKey]: { bytes: sameSizeWrong, contentType: "image/png" } }), ready)).code, "READY_CHECKSUM_MISMATCH");
  assert.equal((await inspectAssetStorage(storage({ [ready.storageKey]: { bytes, contentType: "image/jpeg" } }), ready)).code, "READY_TYPE_SIZE_MISMATCH");
});

function reconciliationDatabase() {
  let writes = 0;
  const row = { ...pending, verifiedAt: null, createdAt: new Date("2025-01-01"), designMemberships: [] };
  const db = {
    uploadedAsset: {
      findMany: async ({ cursor }: { cursor?: { id: string } }) => cursor ? [] : [row],
      findUnique: async () => row,
      updateMany: async () => { writes++; return { count: 1 }; },
    },
    checkoutIntent: { findMany: async () => [] }, orderItem: { findMany: async () => [] }, productionArtifact: { findMany: async () => [] },
  } as unknown as PrismaClient;
  return { db, writes: () => writes };
}

test("dry-run makes no writes; repair performs only the conditional DB transition", async () => {
  const finalKey = finalAssetStorageKey(pending), provider = storage({ [finalKey]: { bytes, contentType: "image/png" } });
  const dry = reconciliationDatabase();
  const dryConfig = assetLifecycleConfig({ ASSET_RECONCILIATION: "dry_run", ASSET_CLEANUP: "disabled", ASSET_LEGACY_ADMIN_DEPENDENCY: "cutover" });
  const dryReport = await createAssetReconciliationService(dry.db, provider, dryConfig).reconcileBatch({ batchSize: 1, now: new Date("2026-08-08") });
  assert.equal(dryReport.repairable, 1); assert.equal(dryReport.repairsPerformed, 0); assert.equal(dry.writes(), 0);
  const repair = reconciliationDatabase();
  const repairConfig = assetLifecycleConfig({ ASSET_RECONCILIATION: "repair", ASSET_CLEANUP: "disabled", ASSET_LEGACY_ADMIN_DEPENDENCY: "cutover" });
  const repaired = await createAssetReconciliationService(repair.db, provider, repairConfig).reconcileBatch({ batchSize: 1, now: new Date("2026-08-08") });
  assert.equal(repaired.repairsPerformed, 1); assert.equal(repair.writes(), 1);
});

test("repair retries a transient database serialization conflict without broadening the update", async () => {
  const fixture = reconciliationDatabase();
  let attempts = 0;
  (fixture.db.uploadedAsset.updateMany as unknown as () => Promise<{ count: number }>) = async () => {
    attempts++;
    if (attempts === 1) throw Object.assign(new Error("serialization conflict"), { code: "P2034" });
    return { count: 1 };
  };
  const config = assetLifecycleConfig({ ASSET_RECONCILIATION: "repair", ASSET_CLEANUP: "disabled", ASSET_LEGACY_ADMIN_DEPENDENCY: "cutover" });
  const report = await createAssetReconciliationService(fixture.db, storage({ [finalAssetStorageKey(pending)]: { bytes, contentType: "image/png" } }), config).reconcileBatch({ batchSize: 1, now: new Date("2026-08-08") });
  assert.equal(report.repairsPerformed, 1);
  assert.equal(attempts, 2);
});

test("cursor batching is stable and repair remains idempotent when no row matches", async () => {
  const fixture = reconciliationDatabase();
  const config = assetLifecycleConfig({ ASSET_RECONCILIATION: "repair", ASSET_CLEANUP: "disabled", ASSET_LEGACY_ADMIN_DEPENDENCY: "cutover" });
  const provider = storage({ [finalAssetStorageKey(pending)]: { bytes, contentType: "image/png" } });
  const first = await createAssetReconciliationService(fixture.db, provider, config).reconcileBatch({ batchSize: 1, now: new Date("2026-08-08") });
  const second = await createAssetReconciliationService(fixture.db, provider, config).reconcileBatch({ cursor: pending.id, batchSize: 1, now: new Date("2026-08-08") });
  assert.equal(first.scanned, 1); assert.equal(second.scanned, 0);
});

test("reconciliation source has no database or storage deletion path", async () => {
  const source = await import("node:fs/promises").then(({ readFile }) => readFile(new URL("../lib/designs/reconciliation.ts", import.meta.url), "utf8"));
  assert.doesNotMatch(source, /\.delete(?:Many)?\s*\(|\.remove\s*\(/);
});

test("duplicate completion converges through stable key and conditional state update", async () => {
  const source = await import("node:fs/promises").then(({ readFile }) => readFile(new URL("../lib/designs/service.ts", import.meta.url), "utf8"));
  assert.match(source, /finalAssetStorageKey\(asset\)/);
  assert.match(source, /writeOnce\(readyKey/);
  assert.match(source, /status:\s*AssetStatus\.PENDING,\s*sha256:\s*inspected\.sha256/);
  assert.match(source, /current\.status\s*!==\s*AssetStatus\.READY/);
  assert.doesNotMatch(source, /\.remove\s*\(/);
});
