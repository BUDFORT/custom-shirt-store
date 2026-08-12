import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createTestPrisma, isolatedTestDatabaseUrl } from "./helpers/test-database.ts";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { customDesignConfig } from "../lib/designs/config.ts";
import { s3DesignAssetStorage } from "../lib/designs/storage/s3.ts";
import { runProductionAssetCleanupRunnerATest } from "../lib/designs/cleanup-production-runner.ts";

let url: string | null = null;
try { url = isolatedTestDatabaseUrl(); } catch (error) { if (process.env.RUN_DATABASE_TESTS === "1") throw error; }
const enabled = !!url && process.env.ASSET_CLEANUP_RUNNER_A_R2_TEST === "enabled";
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const owner = "b".repeat(64);

test("Runner-A one-asset canary uses only an isolated R2 prefix and finalizes a tombstone", { skip: !enabled }, async () => {
  const config = customDesignConfig();
  assert.ok(config.enabled && config.driver === "s3");
  const prefix = `${config.s3.prefix}/runner-a-${randomUUID().replaceAll("-", "")}-test`;
  assert.match(prefix, /test/i);
  const storage = s3DesignAssetStorage({ ...config.s3, prefix });
  const db = createTestPrisma(url!) as PrismaClient;
  const root = await mkdtemp(path.join(os.tmpdir(), "runner-a-r2-"));
  const now = new Date("2026-08-12T12:00:00.000Z");
  const bytes = Buffer.from("runner-a-r2-synthetic-artwork-only"), checksum = sha(bytes);
  const key = `ready/${owner}/${randomUUID().replaceAll("-", "")}.png`;
  let assetId: string | null = null;
  try {
    await storage.writeOnce(key, { bytes, contentType: "image/png" }, { sha256: checksum });
    const asset = await db.uploadedAsset.create({ data: { storageKey: key, fileName: "runner-a-synthetic.png", contentType: "image/png", byteSize: bytes.length, sha256: checksum, ownerKeyHash: owner, status: "READY", verifiedAt: new Date(now.getTime() - 2 * 86_400_000) } });
    assetId = asset.id;
    const artifactsBefore = await db.productionArtifact.count();
    const report = await runProductionAssetCleanupRunnerATest(db, storage, { temporaryStorageRoot: root, now, assetIds: [asset.id] });
    assert.deepEqual({ deleted: report.deleted, tombstoned: report.tombstoned, bytesDeleted: report.bytesDeleted }, { deleted: 1, tombstoned: 1, bytesDeleted: bytes.length });
    assert.equal((await storage.inspectDeletionTarget(key)).state, "ABSENT");
    const tombstone = await db.uploadedAsset.findUniqueOrThrow({ where: { id: asset.id } });
    assert.equal(tombstone.cleanupState, "DELETED"); assert.equal(tombstone.sha256, checksum); assert.equal(tombstone.contentType, "image/png"); assert.equal(tombstone.byteSize, bytes.length);
    assert.equal(await db.assetLifecycleEvent.count({ where: { assetId: asset.id, runId: report.runId } }), 3);
    assert.equal(await db.productionArtifact.count(), artifactsBefore);
    assert.equal(await db.assetCleanupExecutionLease.count({ where: { key: "production" } }), 0);
  } finally {
    // The object is normally absent after the canary. This retry-safe cleanup only
    // addresses its generated key and the disposable database row.
    await storage.remove(key).catch(() => undefined);
    if (assetId) await db.assetLifecycleEvent.deleteMany({ where: { assetId } }).catch(() => undefined);
    if (assetId) await db.uploadedAsset.deleteMany({ where: { id: assetId } }).catch(() => undefined);
    await db.$disconnect(); await rm(root, { recursive: true, force: true });
  }
});
