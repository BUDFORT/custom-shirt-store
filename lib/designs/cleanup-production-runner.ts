import "server-only";
import { createHash, randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { ASSET_CLEANUP_PRODUCTION_CONFIRMATION } from "./lifecycle-config.ts";
import { runAssetCleanupDestructiveTest, type DestructiveTestRunOptions } from "./cleanup-destructive-test.ts";
import type { DesignAssetStorage } from "./storage/contracts.ts";

export const PRODUCTION_CLEANUP_LEASE_KEY = "production";
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const testDatabase = (value: string | undefined) => !!value && /(?:_|-)test$/i.test(new URL(value).pathname.replace(/^\//, ""));

export type ProductionPreflightReason = "CUSTOM_DESIGNS_DISABLED" | "STORAGE_NOT_PRIVATE_S3" | "NODE_ENV_NOT_PRODUCTION" | "CLEANUP_NOT_ENABLED" | "CONFIRMATION_MISSING" | "RETENTION_NOT_APPROVED" | "BACKUP_STALE" | "STABILITY_INCOMPLETE" | "DESIGN_ASSET_INCONSISTENT" | "PAID_COVERAGE_INCOMPLETE" | "BLOCKING_ALERT" | "EXPLICIT_INVOCATION_REQUIRED";
export function evaluateProductionCleanupPreflight(input: Readonly<{ env: Record<string, string | undefined>; backupCurrent: boolean; stabilityComplete: boolean; designAssetClean: boolean; paidCoverageClean: boolean; blockingAlerts: boolean; explicitlyInvoked: boolean }>) {
  const env = input.env, reasons: ProductionPreflightReason[] = [];
  if (env.CUSTOM_DESIGNS !== "enabled") reasons.push("CUSTOM_DESIGNS_DISABLED");
  if (env.DESIGN_STORAGE_DRIVER !== "s3") reasons.push("STORAGE_NOT_PRIVATE_S3");
  if (env.NODE_ENV !== "production") reasons.push("NODE_ENV_NOT_PRODUCTION");
  if (env.ASSET_CLEANUP !== "enabled") reasons.push("CLEANUP_NOT_ENABLED");
  if (env.ASSET_CLEANUP_PRODUCTION_CONFIRMATION !== ASSET_CLEANUP_PRODUCTION_CONFIRMATION) reasons.push("CONFIRMATION_MISSING");
  if (env.ASSET_RETENTION_APPROVAL !== "approved") reasons.push("RETENTION_NOT_APPROVED");
  if (!input.backupCurrent) reasons.push("BACKUP_STALE"); if (!input.stabilityComplete) reasons.push("STABILITY_INCOMPLETE");
  if (!input.designAssetClean) reasons.push("DESIGN_ASSET_INCONSISTENT"); if (!input.paidCoverageClean) reasons.push("PAID_COVERAGE_INCOMPLETE");
  if (input.blockingAlerts) reasons.push("BLOCKING_ALERT"); if (!input.explicitlyInvoked) reasons.push("EXPLICIT_INVOCATION_REQUIRED");
  return reasons.length ? Object.freeze({ state: "BLOCKED" as const, reasons: Object.freeze(reasons) }) : Object.freeze({ state: "READY" as const, reasons: Object.freeze([]) });
}

export async function acquireProductionCleanupLease(database: PrismaClient, runId: string, now: Date, leaseMs = 60_000) {
  const token = randomUUID(), hash = tokenHash(token), expiresAt = new Date(now.getTime() + leaseMs);
  // A read followed by upsert permits two simultaneous callers to overwrite one
  // another. Claim only an expired row, or win the unique-key create race.
  const reclaimed = await database.assetCleanupExecutionLease.updateMany({
    where: { key: PRODUCTION_CLEANUP_LEASE_KEY, expiresAt: { lt: now } },
    data: { tokenHash: hash, holderRunId: runId, acquiredAt: now, renewedAt: now, expiresAt },
  });
  if (reclaimed.count === 1) return Object.freeze({ token, expiresAt });
  try {
    await database.assetCleanupExecutionLease.create({ data: { key: PRODUCTION_CLEANUP_LEASE_KEY, tokenHash: hash, holderRunId: runId, acquiredAt: now, renewedAt: now, expiresAt } });
    return Object.freeze({ token, expiresAt });
  } catch (error) {
    // The primary-key conflict is the expected competing-runner outcome. Do not
    // disclose database details from this server-only test bridge.
    if ((error as { code?: string }).code === "P2002") return null;
    throw error;
  }
}
export async function releaseProductionCleanupLease(database: PrismaClient, runId: string, token: string) {
  return (await database.assetCleanupExecutionLease.deleteMany({ where: { key: PRODUCTION_CLEANUP_LEASE_KEY, holderRunId: runId, tokenHash: tokenHash(token) } })).count === 1;
}

function assertRunnerATestOnly(env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== "test" || env.RUN_DATABASE_TESTS !== "1" || env.ASSET_CLEANUP_RUNNER_A_TEST !== "enabled" || !testDatabase(env.TEST_DATABASE_URL) || env.TEST_DATABASE_URL === env.DATABASE_URL || env.DESIGN_STORAGE_DRIVER !== "s3" || !env.DESIGN_S3_PREFIX?.includes("test")) throw new Error("Runner-A is available only to the isolated destructive test harness.");
}

/** Runner-A bridge: production semantics, but invocation is deliberately test-only until Runner-B approval. */
export async function runProductionAssetCleanupRunnerATest(database: PrismaClient, storage: DesignAssetStorage, options: Omit<DestructiveTestRunOptions, "batchSize" | "maxBytes" | "timeBudgetMs">) {
  assertRunnerATestOnly();
  const runId = `runner_a_${randomUUID().replaceAll("-", "")}`;
  const lease = await acquireProductionCleanupLease(database, runId, options.now);
  if (!lease) throw new Error("Production cleanup lease is held.");
  try {
    const root = path.resolve(options.temporaryStorageRoot);
    if (!root.startsWith(path.resolve(os.tmpdir()))) throw new Error("Runner-A temporary storage must be isolated.");
    return await runAssetCleanupDestructiveTest(database, storage, { ...options, batchSize: 1, maxBytes: 5 * 1024 * 1024, timeBudgetMs: 30_000 });
  } finally { await releaseProductionCleanupLease(database, runId, lease.token); }
}
