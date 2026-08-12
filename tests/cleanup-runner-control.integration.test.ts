import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createTestPrisma, isolatedTestDatabaseUrl } from "./helpers/test-database.ts";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { localDesignAssetStorage } from "../lib/designs/storage/local.ts";
import { runAssetCleanupDestructiveTest } from "../lib/designs/cleanup-destructive-test.ts";

let url: string | null = null;
try { url = isolatedTestDatabaseUrl(); } catch (error) { if (process.env.RUN_DATABASE_TESTS === "1") throw error; }
const now = new Date("2026-08-12T12:00:00.000Z"), owner = "a".repeat(64);
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
async function withHarness(work: (db: PrismaClient, storage: ReturnType<typeof localDesignAssetStorage>, root: string) => Promise<void>) {
  if (!url) return;
  const root = await mkdtemp(path.join(os.tmpdir(), "runner-a-control-")), db = createTestPrisma(url) as PrismaClient;
  const before = { node: process.env.NODE_ENV, opt: process.env.ASSET_CLEANUP_TEST_DESTRUCTIVE, cleanup: process.env.ASSET_CLEANUP, legacy: process.env.ASSET_LEGACY_ADMIN_DEPENDENCY, grace: process.env.ASSET_READY_UNUSED_GRACE_DAYS };
  Object.assign(process.env, { NODE_ENV: "test", ASSET_CLEANUP_TEST_DESTRUCTIVE: "enabled", ASSET_CLEANUP: "dry_run", ASSET_LEGACY_ADMIN_DEPENDENCY: "cutover", ASSET_READY_UNUSED_GRACE_DAYS: "1" });
  try { await work(db, localDesignAssetStorage(root), root); } finally {
    await db.$disconnect(); await rm(root, { recursive: true, force: true });
    for (const [key, value] of Object.entries({ NODE_ENV: before.node, ASSET_CLEANUP_TEST_DESTRUCTIVE: before.opt, ASSET_CLEANUP: before.cleanup, ASSET_LEGACY_ADMIN_DEPENDENCY: before.legacy, ASSET_READY_UNUSED_GRACE_DAYS: before.grace })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}
async function asset(db: PrismaClient, storage: ReturnType<typeof localDesignAssetStorage>, value = Buffer.from(randomUUID())) {
  const id = randomUUID().replaceAll("-", ""), key = `ready/${owner}/${id}.png`, sha256 = hash(value);
  await storage.writeOnce(key, { bytes: value, contentType: "image/png" }, { sha256 });
  return db.uploadedAsset.create({ data: { storageKey: key, fileName: "runner-a.png", contentType: "image/png", byteSize: value.length, sha256, ownerKeyHash: owner, status: "READY", verifiedAt: new Date(now.getTime() - 2 * 86_400_000) } });
}
test("Runner-A controls: pause barriers, integrity stop, byte cap, and deterministic time cap", { skip: !url }, async () => withHarness(async (db, storage, root) => {
  const paused = await asset(db, storage);
  const noClaim = await runAssetCleanupDestructiveTest(db, storage, { temporaryStorageRoot: root, now, assetIds: [paused.id], mayContinue: stage => stage !== "before_claim" });
  assert.equal(noClaim.claimed, 0); assert.equal((await storage.inspectDeletionTarget(paused.storageKey)).state, "PRESENT");
  const beforeDelete = await asset(db, storage);
  await runAssetCleanupDestructiveTest(db, storage, { temporaryStorageRoot: root, now, assetIds: [beforeDelete.id], mayContinue: stage => stage !== "before_deleting" });
  assert.equal((await db.uploadedAsset.findUniqueOrThrow({ where: { id: beforeDelete.id } })).cleanupState, "NONE");
  const corrupt = await asset(db, storage), later = await asset(db, storage);
  await storage.remove(corrupt.storageKey);
  const integrity = await runAssetCleanupDestructiveTest(db, storage, { temporaryStorageRoot: root, now, batchSize: 2, assetIds: [corrupt.id, later.id] });
  assert.equal(integrity.integrityFailures, 1); assert.equal((await db.uploadedAsset.findUniqueOrThrow({ where: { id: later.id } })).cleanupState, "NONE");
  const tooLarge = await asset(db, storage, Buffer.alloc(32));
  const cap = await runAssetCleanupDestructiveTest(db, storage, { temporaryStorageRoot: root, now, assetIds: [tooLarge.id], maxBytes: 31 });
  assert.equal(cap.deleted, 0);
  const timed = await asset(db, storage);
  const time = await runAssetCleanupDestructiveTest(db, storage, { temporaryStorageRoot: root, now, assetIds: [timed.id], timeBudgetMs: 1, nowMs: (() => { let calls = 0; return () => ++calls === 1 ? 0 : 1; })() });
  assert.equal(time.claimed, 0);
}));
