import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { createAssetEligibilityService } from "./eligibility.ts";
import { assetLifecycleConfig } from "./lifecycle-config.ts";

type CleanupConfig = ReturnType<typeof assetLifecycleConfig>;
type ClaimInput = { assetId: string; runId: string; now: Date; config?: CleanupConfig };
type ClaimResult = Readonly<{ claimed: boolean; claimId?: string; reason: string; reclaimed: boolean }>;
type ReasonCounts = Record<string, number>;

const claimReason = (reason: string, claimId: string) => `${reason}; claim=${claimId}`;
const count = (target: ReasonCounts, reason: string) => { target[reason] = (target[reason] ?? 0) + 1; };

/** Acquires a temporary dry-run claim. It never reads or mutates storage. */
export async function acquireAssetCleanupClaim(database: PrismaClient, input: ClaimInput): Promise<ClaimResult> {
  const config = input.config ?? assetLifecycleConfig();
  if (config.cleanup !== "dry_run") throw new Error("Destructive cleanup is not implemented.");
  const evaluate = createAssetEligibilityService(database, config);
  const initial = await evaluate(input.assetId, input.now);
  if (initial.outcome !== "eligible") {
    await database.assetLifecycleEvent.create({ data: { assetId: input.assetId, runId: input.runId, type: initial.outcome === "incident" ? "INCIDENT_ENCOUNTERED" : "CANDIDATE_EVALUATED", reason: initial.reason } });
    return Object.freeze({ claimed: false, reason: initial.reason, reclaimed: false });
  }
  const staleBefore = new Date(input.now.getTime() - config.cleanupClaimTimeoutMs);
  const existing = await database.uploadedAsset.findUnique({ where: { id: input.assetId }, select: { cleanupState: true, cleanupClaimedAt: true } });
  const claimId = randomUUID();
  const update = await database.uploadedAsset.updateMany({
    where: { id: input.assetId, OR: [{ cleanupState: "NONE" }, { cleanupState: "CLAIMED", cleanupClaimedAt: { lt: staleBefore } }] },
    data: { cleanupState: "CLAIMED", cleanupClaimId: claimId, cleanupClaimedAt: input.now, cleanupAttempts: { increment: 1 } },
  });
  if (!update.count) return Object.freeze({ claimed: false, reason: "BLOCKED_BY_ACTIVE_CLAIM", reclaimed: false });
  const reclaimed = existing?.cleanupState === "CLAIMED" && !!existing.cleanupClaimedAt && existing.cleanupClaimedAt < staleBefore;
  if (reclaimed) await database.assetLifecycleEvent.create({ data: { assetId: input.assetId, runId: input.runId, type: "CLAIM_RECLAIMED", reason: "STALE_CLAIM" } });
  await database.assetLifecycleEvent.create({ data: { assetId: input.assetId, runId: input.runId, type: "CLAIM_ACQUIRED", reason: claimReason(initial.reason, claimId) } });
  return Object.freeze({ claimed: true, claimId, reason: initial.reason, reclaimed });
}

/** Only the run that acquired the current token may release it. Repeated release is harmless. */
export async function releaseAssetCleanupClaim(database: PrismaClient, input: { assetId: string; runId: string; claimId: string; reason: string }): Promise<boolean> {
  const acquired = await database.assetLifecycleEvent.findFirst({ where: { assetId: input.assetId, runId: input.runId, type: "CLAIM_ACQUIRED", reason: { contains: `claim=${input.claimId}` } }, select: { id: true } });
  if (!acquired) return false;
  const released = await database.uploadedAsset.updateMany({ where: { id: input.assetId, cleanupState: "CLAIMED", cleanupClaimId: input.claimId }, data: { cleanupState: "NONE", cleanupClaimId: null, cleanupClaimedAt: null } });
  if (!released.count) return false;
  await database.assetLifecycleEvent.create({ data: { assetId: input.assetId, runId: input.runId, type: "CLAIM_RELEASED", reason: input.reason } });
  return true;
}

export async function runAssetCleanup(database: PrismaClient, options: { mode: "dry_run"; batchSize?: number; cursor?: string; now: Date; allowEnabledDryRun?: boolean }) {
  const configured = assetLifecycleConfig();
  if (options.mode !== "dry_run" || (configured.cleanup !== "dry_run" && !(configured.cleanup === "enabled" && options.allowEnabledDryRun))) throw new Error("Destructive cleanup is not implemented.");
  // This run never calls storage deletion. Enabled mode can request this same
  // authoritative parity scan before a separately guarded Runner-B execution.
  const config = configured.cleanup === "enabled" ? { ...configured, cleanup: "dry_run" as const } : configured;
  const batchSize = Math.min(Math.max(options.batchSize ?? 25, 1), 100);
  const run = await database.assetCleanupRun.create({ data: { mode: "DRY_RUN", batchSize, cursor: options.cursor } });
  const rows = await database.uploadedAsset.findMany({ orderBy: { id: "asc" }, take: batchSize, ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}), select: { id: true } });
  const evaluate = createAssetEligibilityService(database, config);
  let eligible = 0, blocked = 0, incidents = 0, estimatedBytes = 0, claimed = 0, released = 0, reclaimed = 0;
  const blockedReasonCounts: ReasonCounts = {}, incidentReasonCounts: ReasonCounts = {};
  for (const row of rows) {
    const initial = await evaluate(row.id, options.now);
    if (initial.outcome === "eligible") {
      eligible++; estimatedBytes += initial.estimatedBytes;
      const claim = await acquireAssetCleanupClaim(database, { assetId: row.id, runId: run.id, now: options.now, config });
      if (!claim.claimed) { blocked++; count(blockedReasonCounts, claim.reason); continue; }
      claimed++;
      if (claim.reclaimed) reclaimed++;
      const recheck = await evaluate(row.id, options.now);
      if (recheck.outcome === "blocked") { blocked++; count(blockedReasonCounts, recheck.reason); await database.assetLifecycleEvent.create({ data: { assetId: row.id, runId: run.id, type: "ELIGIBILITY_CHANGED", reason: recheck.reason } }); }
      if (recheck.outcome === "incident") { incidents++; count(incidentReasonCounts, recheck.reason); await database.assetLifecycleEvent.create({ data: { assetId: row.id, runId: run.id, type: "INCIDENT_ENCOUNTERED", reason: recheck.reason } }); }
      if (await releaseAssetCleanupClaim(database, { assetId: row.id, runId: run.id, claimId: claim.claimId!, reason: recheck.reason })) released++;
    } else if (initial.outcome === "blocked") { blocked++; count(blockedReasonCounts, initial.reason); await database.assetLifecycleEvent.create({ data: { assetId: row.id, runId: run.id, type: "CANDIDATE_EVALUATED", reason: initial.reason } }); }
    else { incidents++; count(incidentReasonCounts, initial.reason); await database.assetLifecycleEvent.create({ data: { assetId: row.id, runId: run.id, type: "INCIDENT_ENCOUNTERED", reason: initial.reason } }); }
  }
  const report = Object.freeze({ runId: run.id, scanned: rows.length, eligible, blocked, incidents, claimsAcquired: claimed, claimsReleased: released, staleClaimsReclaimed: reclaimed, estimatedEligibleBytes: estimatedBytes, blockedReasonCounts, incidentReasonCounts, nextCursor: rows.length === batchSize ? rows.at(-1)?.id ?? null : null });
  await database.assetCleanupRun.update({ where: { id: run.id }, data: { status: "COMPLETED", completedAt: options.now, scanned: report.scanned, eligible, blocked, incidents, claimed, released, estimatedBytes } });
  return report;
}
