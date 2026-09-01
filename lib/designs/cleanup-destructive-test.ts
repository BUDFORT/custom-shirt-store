import "server-only";

import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { cleanupFailureClass, cleanupRetryAt, type CleanupFailureCode } from "./cleanup-retry.ts";
import { createAssetEligibilityService } from "./eligibility.ts";
import { assetLifecycleConfig } from "./lifecycle-config.ts";
import type { DesignAssetStorage, ExpectedStoredArtwork } from "./storage/contracts.ts";
import { isApprovedNeonTarget } from "../database/neon-target.ts";

const COMPONENTS = ["payload", "type", "sha256"] as const;
const TEST_OPT_IN = "ASSET_CLEANUP_TEST_DESTRUCTIVE";
const DEFAULT_MAX_ATTEMPTS = 5;

export type DestructiveTestRunOptions = Readonly<{
  temporaryStorageRoot: string;
  now: Date;
  batchSize?: number;
  maxBytes?: number;
  timeBudgetMs?: number;
  cursor?: string;
  assetIds?: readonly string[];
  maxAttempts?: number;
  beforeRevalidation?: (input: Readonly<{ assetId: string; runId: string; claimId: string }>) => Promise<void> | void;
  beforeFinalize?: (input: Readonly<{ assetId: string; runId: string }>) => Promise<void> | void;
  /** Test-only pause barrier; never exposed to an application invocation surface. */
  mayContinue?: (stage: "before_claim" | "before_deleting" | "after_delete") => Promise<boolean> | boolean;
  nowMs?: () => number;
  /** Internal server-only authorization supplied by Runner-B; never user input. */
  runnerAuthorization?: "runner_b";
  operatorLabel?: string;
  freshDryRunId?: string;
  preflightSummary?: Record<string, unknown>;
}>;

export type DestructiveTestRunReport = Readonly<{
  runId: string;
  scanned: number;
  eligible: number;
  claimed: number;
  deleted: number;
  tombstoned: number;
  retryableFailures: number;
  integrityFailures: number;
  operatorReview: number;
  bytesDeleted: number;
  staleClaimsReclaimed: number;
  nextCursor: string | null;
}>;

function assertDestructiveTestGuards(rootInput: string, env: NodeJS.ProcessEnv = process.env) {
  const testUrl = env.TEST_DATABASE_URL;
  const root = path.resolve(rootInput);
  const temporaryRoot = path.resolve(os.tmpdir());
  const insideTemporaryRoot = root === temporaryRoot || root.startsWith(`${temporaryRoot}${path.sep}`);
  if (env.NODE_ENV !== "test" || env.RUN_DATABASE_TESTS !== "1" || env[TEST_OPT_IN] !== "enabled" || !isApprovedNeonTarget(testUrl ?? "", "test") || !insideTemporaryRoot) {
    throw new Error("Destructive cleanup is available only to the isolated test harness.");
  }
}

function expectedAsset(row: { sha256: string | null; contentType: string; byteSize: number }): ExpectedStoredArtwork | null {
  if (!row.sha256) return null;
  return Object.freeze({ sha256: row.sha256, contentType: row.contentType, byteSize: row.byteSize, components: COMPONENTS });
}

async function writeEvent(database: PrismaClient, input: { assetId: string; runId: string; type: "CLAIM_ACQUIRED" | "CLAIM_RELEASED" | "CLAIM_RECLAIMED" | "ELIGIBILITY_CHANGED" | "INCIDENT_ENCOUNTERED" | "DELETE_STARTED" | "DELETE_VERIFIED" | "DELETE_FAILED" | "DELETE_RECOVERED" | "OPERATOR_REVIEW_REQUIRED"; reason: string; attempt?: number }) {
  await database.assetLifecycleEvent.create({ data: { assetId: input.assetId, runId: input.runId, type: input.type, reason: input.reason, attempt: input.attempt ?? 0 } });
}

async function release(database: PrismaClient, assetId: string, claimId: string, runId: string, reason: string) {
  const updated = await database.uploadedAsset.updateMany({ where: { id: assetId, cleanupState: "CLAIMED", cleanupClaimId: claimId }, data: { cleanupState: "NONE", cleanupClaimId: null, cleanupClaimedAt: null } });
  if (updated.count) await writeEvent(database, { assetId, runId, type: "CLAIM_RELEASED", reason });
  return updated.count === 1;
}

async function fail(database: PrismaClient, input: { assetId: string; runId: string; claimId: string; now: Date; code: CleanupFailureCode; attempt: number; maxAttempts: number }) {
  const classification = cleanupFailureClass(input.code);
  const retryable = classification === "RETRYABLE" && input.attempt < input.maxAttempts;
  const nextRetryAt = retryable ? cleanupRetryAt({ now: input.now, attempt: input.attempt, baseSeconds: 300, maxSeconds: 86_400, jitterRatio: 0, random: () => 0 }) : null;
  const existing = await database.uploadedAsset.findUnique({ where: { id: input.assetId }, select: { deleteFirstFailedAt: true } });
  const updated = await database.uploadedAsset.updateMany({
    where: { id: input.assetId, cleanupState: "DELETING", cleanupClaimId: input.claimId },
    data: {
      cleanupState: "FAILED", cleanupClaimId: null, cleanupClaimedAt: null,
      deleteFailureCode: input.code, deleteFirstFailedAt: existing?.deleteFirstFailedAt ?? input.now,
      deleteLastFailedAt: input.now, deleteNextRetryAt: nextRetryAt,
    },
  });
  if (!updated.count) return Object.freeze({ retryable: false, integrity: false, operatorReview: false });
  await writeEvent(database, { assetId: input.assetId, runId: input.runId, type: "DELETE_FAILED", reason: input.code, attempt: input.attempt });
  const integrity = classification === "INTEGRITY";
  const operatorReview = integrity || !retryable;
  if (operatorReview) await writeEvent(database, { assetId: input.assetId, runId: input.runId, type: "OPERATOR_REVIEW_REQUIRED", reason: input.code, attempt: input.attempt });
  return Object.freeze({ retryable, integrity, operatorReview });
}

async function finalize(database: PrismaClient, input: { assetId: string; runId: string; claimId: string; now: Date; byteSize: number; attempt: number }) {
  const updated = await database.uploadedAsset.updateMany({
    where: { id: input.assetId, cleanupState: "DELETING", cleanupClaimId: input.claimId },
    data: { cleanupState: "DELETED", cleanupClaimId: null, cleanupClaimedAt: null, deletedAt: input.now, deletionVerifiedAt: input.now, deleteFailureCode: null, deleteNextRetryAt: null },
  });
  if (!updated.count) return false;
  await writeEvent(database, { assetId: input.assetId, runId: input.runId, type: "DELETE_VERIFIED", reason: "TOMBSTONE_FINALIZED", attempt: input.attempt });
  return true;
}

/**
 * Test-only destructive workflow. It is intentionally not reachable from an HTTP route,
 * normal CLI, or normal lifecycle configuration. It retains the database row and source
 * provenance; only a complete temporary-storage representation can be removed.
 */
export async function runAssetCleanupDestructiveTest(database: PrismaClient, storage: DesignAssetStorage, options: DestructiveTestRunOptions): Promise<DestructiveTestRunReport> {
  if (options.runnerAuthorization !== "runner_b") assertDestructiveTestGuards(options.temporaryStorageRoot);
  const nowMs = options.nowMs ?? Date.now;
  const startedAt = nowMs();
  const batchSize = Math.min(Math.max(options.batchSize ?? 25, 1), 100);
  const maxBytes = Math.max(options.maxBytes ?? Number.MAX_SAFE_INTEGER, 0);
  const timeBudgetMs = Math.min(Math.max(options.timeBudgetMs ?? 30_000, 1), 60_000);
  const maxAttempts = Math.min(Math.max(options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS, 1), 20);
  const config = assetLifecycleConfig({ ...process.env, ASSET_CLEANUP: "dry_run" });
  const run = await database.assetCleanupRun.create({ data: { mode: "ENABLED", batchSize, cursor: options.cursor, operatorLabel: options.operatorLabel, freshDryRunId: options.freshDryRunId, preflightSummary: options.preflightSummary as never } });
  const staleBefore = new Date(options.now.getTime() - config.cleanupClaimTimeoutMs);
  const rows = await database.uploadedAsset.findMany({
    where: { ...(options.assetIds ? { id: { in: [...new Set(options.assetIds)] } } : {}), OR: [
      { cleanupState: "NONE" },
      { cleanupState: "FAILED", deleteNextRetryAt: { lte: options.now } },
      { cleanupState: "DELETING", cleanupClaimedAt: { lt: staleBefore } },
    ] },
    orderBy: { id: "asc" }, take: batchSize + 1,
    ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}),
    select: { id: true },
  });
  const candidates = rows.slice(0, batchSize);
  const evaluate = createAssetEligibilityService(database, config);
  const report = { runId: run.id, scanned: 0, eligible: 0, claimed: 0, deleted: 0, tombstoned: 0, retryableFailures: 0, integrityFailures: 0, operatorReview: 0, bytesDeleted: 0, staleClaimsReclaimed: 0, nextCursor: rows.length > batchSize ? candidates.at(-1)?.id ?? null : null };

  for (const candidate of candidates) {
    if (nowMs() - startedAt >= timeBudgetMs) break;
    if (!(await options.mayContinue?.("before_claim") ?? true)) break;
    report.scanned++;
    const initial = await evaluate(candidate.id, options.now);
    if (initial.outcome !== "eligible") {
      await writeEvent(database, { assetId: candidate.id, runId: run.id, type: initial.outcome === "incident" ? "INCIDENT_ENCOUNTERED" : "ELIGIBILITY_CHANGED", reason: initial.reason });
      continue;
    }
    if (report.bytesDeleted + initial.estimatedBytes > maxBytes) break;
    report.eligible++;

    const beforeClaim = await database.uploadedAsset.findUniqueOrThrow({ where: { id: candidate.id }, select: { cleanupState: true, cleanupClaimedAt: true, deletionStartedAt: true } });
    const claimId = randomUUID();
    const allowed = beforeClaim.cleanupState === "NONE"
      ? { cleanupState: "NONE" as const }
      : beforeClaim.cleanupState === "FAILED"
        ? { cleanupState: "FAILED" as const, deleteNextRetryAt: { lte: options.now } }
        : { cleanupState: "DELETING" as const, cleanupClaimedAt: { lt: staleBefore } };
    const claimed = await database.uploadedAsset.updateMany({ where: { id: candidate.id, ...allowed }, data: { cleanupState: "CLAIMED", cleanupClaimId: claimId, cleanupClaimedAt: options.now, cleanupAttempts: { increment: 1 } } });
    if (!claimed.count) continue;
    report.claimed++;
    const staleDeleting = beforeClaim.cleanupState === "DELETING";
    const priorOwnedDelete = beforeClaim.deletionStartedAt !== null;
    if (staleDeleting) { report.staleClaimsReclaimed++; await writeEvent(database, { assetId: candidate.id, runId: run.id, type: "DELETE_RECOVERED", reason: "STALE_DELETING_RECLAIMED" }); }
    await writeEvent(database, { assetId: candidate.id, runId: run.id, type: "CLAIM_ACQUIRED", reason: `DESTRUCTIVE_TEST_CLAIM; claim=${claimId}` });

    await options.beforeRevalidation?.({ assetId: candidate.id, runId: run.id, claimId });
    const recheck = await evaluate(candidate.id, options.now);
    if (recheck.outcome !== "eligible") { await release(database, candidate.id, claimId, run.id, recheck.reason); continue; }
    const source = await database.uploadedAsset.findUniqueOrThrow({ where: { id: candidate.id }, select: { storageKey: true, sha256: true, contentType: true, byteSize: true, deletionStartedAt: true } });
    const expected = expectedAsset(source);
    if (!expected) {
      const failure = await fail(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, code: "SOURCE_IDENTITY_MISMATCH", attempt: 1, maxAttempts });
      report.integrityFailures += Number(failure.integrity); report.operatorReview += Number(failure.operatorReview); break;
    }
    if (!(await options.mayContinue?.("before_deleting") ?? true)) { await release(database, candidate.id, claimId, run.id, "RUNNER_PAUSED_BEFORE_DELETING"); break; }
    const transitioned = await database.uploadedAsset.updateMany({ where: { id: candidate.id, cleanupState: "CLAIMED", cleanupClaimId: claimId }, data: { cleanupState: "DELETING", cleanupClaimedAt: options.now, deletionStartedAt: source.deletionStartedAt ?? options.now, deleteAttemptCount: { increment: 1 } } });
    if (!transitioned.count) continue;
    const attempt = (await database.uploadedAsset.findUniqueOrThrow({ where: { id: candidate.id }, select: { deleteAttemptCount: true } })).deleteAttemptCount;
    await writeEvent(database, { assetId: candidate.id, runId: run.id, type: "DELETE_STARTED", reason: "PRE_DELETE_VERIFICATION", attempt });
    const inspection = await storage.inspectDeletionTarget(source.storageKey, expected.components);
    if (inspection.state === "ABSENT" && !priorOwnedDelete) {
      const failure = await fail(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, code: "SOURCE_IDENTITY_MISMATCH", attempt, maxAttempts });
      report.integrityFailures += Number(failure.integrity); report.operatorReview += Number(failure.operatorReview); break;
    }
    if (inspection.state === "PARTIAL") {
      const failure = await fail(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, code: "STORAGE_PARTIAL_COMPONENTS", attempt, maxAttempts });
      report.integrityFailures += Number(failure.integrity); report.operatorReview += Number(failure.operatorReview); break;
    }
    if (inspection.state === "UNAVAILABLE") {
      const failure = await fail(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, code: "STORAGE_UNAVAILABLE", attempt, maxAttempts });
      report.retryableFailures += Number(failure.retryable); report.operatorReview += Number(failure.operatorReview); break;
    }
    if (inspection.state === "PRESENT" && (inspection.sha256 !== expected.sha256 || inspection.contentType !== expected.contentType || inspection.byteSize !== expected.byteSize)) {
      const failure = await fail(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, code: "SOURCE_IDENTITY_MISMATCH", attempt, maxAttempts });
      report.integrityFailures += Number(failure.integrity); report.operatorReview += Number(failure.operatorReview); break;
    }
    const receipt = inspection.state === "ABSENT"
      ? { outcome: "ALREADY_ABSENT" as const }
      : await storage.deleteVerified(source.storageKey, expected);
    if (receipt.outcome === "IDENTITY_MISMATCH") {
      const failure = await fail(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, code: "SOURCE_IDENTITY_MISMATCH", attempt, maxAttempts });
      report.integrityFailures += Number(failure.integrity); report.operatorReview += Number(failure.operatorReview); break;
    }
    if (receipt.outcome === "PARTIAL") {
      const failure = await fail(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, code: "STORAGE_PARTIAL_COMPONENTS", attempt, maxAttempts });
      report.integrityFailures += Number(failure.integrity); report.operatorReview += Number(failure.operatorReview); break;
    }
    if (receipt.outcome === "UNAVAILABLE") {
      const failure = await fail(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, code: "POST_DELETE_VERIFICATION_UNAVAILABLE", attempt, maxAttempts });
      report.retryableFailures += Number(failure.retryable); report.operatorReview += Number(failure.operatorReview); break;
    }
    try {
      await options.beforeFinalize?.({ assetId: candidate.id, runId: run.id });
      if (await finalize(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, byteSize: source.byteSize, attempt })) {
        report.deleted++; report.tombstoned++; report.bytesDeleted += source.byteSize;
      }
    } catch {
      const failure = await fail(database, { assetId: candidate.id, runId: run.id, claimId, now: options.now, code: "FINALIZE_DATABASE_UNAVAILABLE", attempt, maxAttempts });
      report.retryableFailures += Number(failure.retryable); report.operatorReview += Number(failure.operatorReview);
      break;
    }
    if (!(await options.mayContinue?.("after_delete") ?? true)) break;
  }
  await database.assetCleanupRun.update({ where: { id: run.id }, data: { status: "COMPLETED", completedAt: options.now, scanned: report.scanned, eligible: report.eligible, claimed: report.claimed, deleted: report.deleted, failed: report.retryableFailures + report.integrityFailures, tombstoned: report.tombstoned, retryableFailures: report.retryableFailures, integrityFailures: report.integrityFailures, operatorReview: report.operatorReview, bytesDeleted: report.bytesDeleted, staleClaimsReclaimed: report.staleClaimsReclaimed } });
  return Object.freeze(report);
}
