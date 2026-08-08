import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { isolatedTestDatabaseUrl, createTestPrisma } from "./helpers/test-database.ts";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { localDesignAssetStorage } from "../lib/designs/storage/local.ts";
import { finalAssetStorageKey } from "../lib/designs/lifecycle-keys.ts";
import { assetLifecycleConfig } from "../lib/designs/lifecycle-config.ts";
import { createAssetReconciliationService } from "../lib/designs/reconciliation.ts";

let testUrl: string | null = null;
try { testUrl = isolatedTestDatabaseUrl(); } catch (error) { if (process.env.RUN_DATABASE_TESTS === "1") throw error; }

test("exact final bytes permit only a guarded PENDING-to-READY repair", { skip: !testUrl }, async () => {
  const database = createTestPrisma(testUrl!) as PrismaClient;
  const root = await mkdtemp(path.join(tmpdir(), "threadform-lifecycle-"));
  const storage = localDesignAssetStorage(root);
  const bytes = Buffer.from("isolated-lifecycle-artwork");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const ownerKeyHash = "c".repeat(64);
  let assetId = "";
  try {
    const asset = await database.uploadedAsset.create({ data: { storageKey: `quarantine/${ownerKeyHash}/${"d".repeat(16)}.png`, fileName: "fixture.png", contentType: "image/png", byteSize: bytes.length, status: "PENDING", ownerKeyHash, sha256, expiresAt: new Date("2026-01-01") }, select: { id: true } });
    assetId = asset.id;
    const finalKey = finalAssetStorageKey({ id: assetId, ownerKeyHash, contentType: "image/png" });
    await storage.writeOnce(finalKey, { bytes, contentType: "image/png" }, { sha256 });
    const config = assetLifecycleConfig({ ASSET_RECONCILIATION: "repair", ASSET_CLEANUP: "disabled", ASSET_LEGACY_ADMIN_DEPENDENCY: "cutover" });
    const report = await createAssetReconciliationService(database, storage, config).reconcileBatch({ batchSize: 500, now: new Date("2026-08-08") });
    assert.ok(report.repairsPerformed >= 1);
    const repaired = await database.uploadedAsset.findUniqueOrThrow({ where: { id: assetId }, select: { status: true, storageKey: true, sha256: true } });
    assert.deepEqual(repaired, { status: "READY", storageKey: finalKey, sha256 });
  } finally {
    if (assetId) await database.uploadedAsset.deleteMany({ where: { id: assetId } });
    await database.$disconnect();
    await rm(root, { recursive: true, force: true });
  }
});
