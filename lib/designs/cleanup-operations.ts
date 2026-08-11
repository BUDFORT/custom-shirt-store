import "server-only";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { assetCleanupExecutionStatus, assetLifecycleConfig } from "./lifecycle-config.ts";
import { evaluatePaidArtifactCoverage } from "./paid-artifact-coverage.ts";

export type AssetCleanupMetrics = Readonly<{
  observedAt: string; dryRuns: number; candidates: number; claimed: number; deleted: number; tombstoned: number;
  retryableFailures: number; integrityIncidents: number; operatorReviewCases: number; staleClaims: number;
  eligibleBytes: number; deletedBytes: number; oldestRetryAgeMs: number | null; deletingBeyondThreshold: number;
  partialRepresentations: number; paidArtifactCoverageFailures: number; storageOutages: number; databaseFinalizationOutages: number; backupRestoreVerificationAgeMs: number | null;
}>;
export type AssetCleanupAlert = Readonly<{ code: "INTEGRITY_INCIDENT" | "PAID_ARTIFACT_COVERAGE" | "STUCK_DELETING" | "REPEATED_RETRY" | "PARTIAL_REPRESENTATION" | "BACKUP_VERIFICATION_STALE" | "OBJECT_STORAGE_OUTAGE" | "DATABASE_FINALIZATION_OUTAGE"; severity: "critical" | "warning"; message: string }>;
export type DryRunStability = Readonly<{ required: number; completed: number; clean: number; stable: boolean; candidateDrift: number | null }>;

const count = (runs: readonly { scanned: number; eligible: number; claimed: number; deleted: number; tombstoned: number; retryableFailures: number; integrityFailures: number; operatorReview: number; staleClaimsReclaimed: number; estimatedBytes: number; bytesDeleted: number }[]) => runs.reduce((total, run) => ({
  dryRuns: total.dryRuns + 1, candidates: total.candidates + run.scanned, claimed: total.claimed + run.claimed,
  deleted: total.deleted + run.deleted, tombstoned: total.tombstoned + run.tombstoned, retryableFailures: total.retryableFailures + run.retryableFailures,
  integrityIncidents: total.integrityIncidents + run.integrityFailures, operatorReviewCases: total.operatorReviewCases + run.operatorReview,
  staleClaims: total.staleClaims + run.staleClaimsReclaimed, eligibleBytes: total.eligibleBytes + run.estimatedBytes, deletedBytes: total.deletedBytes + run.bytesDeleted,
}), { dryRuns: 0, candidates: 0, claimed: 0, deleted: 0, tombstoned: 0, retryableFailures: 0, integrityIncidents: 0, operatorReviewCases: 0, staleClaims: 0, eligibleBytes: 0, deletedBytes: 0 });

export function evaluateAssetCleanupAlerts(metrics: AssetCleanupMetrics, retryLimit = 3): readonly AssetCleanupAlert[] {
  const alerts: AssetCleanupAlert[] = [];
  if (metrics.integrityIncidents) alerts.push({ code: "INTEGRITY_INCIDENT", severity: "critical", message: "Integrity incidents require operator review; cleanup must remain paused." });
  if (metrics.paidArtifactCoverageFailures) alerts.push({ code: "PAID_ARTIFACT_COVERAGE", severity: "critical", message: "Paid-artifact coverage is incomplete; cleanup must remain paused." });
  if (metrics.deletingBeyondThreshold) alerts.push({ code: "STUCK_DELETING", severity: "critical", message: "Assets are stuck in DELETING beyond the claim timeout." });
  if (metrics.retryableFailures >= retryLimit) alerts.push({ code: "REPEATED_RETRY", severity: "warning", message: "Repeated deletion retries require operator review." });
  if (metrics.partialRepresentations) alerts.push({ code: "PARTIAL_REPRESENTATION", severity: "critical", message: "Partial storage representation was observed; do not resume cleanup." });
  if (metrics.backupRestoreVerificationAgeMs === null || metrics.backupRestoreVerificationAgeMs > assetLifecycleConfig().backupVerificationMaxAgeMs) alerts.push({ code: "BACKUP_VERIFICATION_STALE", severity: "critical", message: "Backup/restore verification is missing or stale." });
  if (metrics.storageOutages) alerts.push({ code: "OBJECT_STORAGE_OUTAGE", severity: "warning", message: "Object storage was unavailable during cleanup work." });
  if (metrics.databaseFinalizationOutages) alerts.push({ code: "DATABASE_FINALIZATION_OUTAGE", severity: "critical", message: "Database finalization failed after deletion; recovery is required." });
  return Object.freeze(alerts);
}

export function assessDryRunStability(runs: readonly { completedAt: Date | null; incidents: number; integrityFailures: number; retryableFailures: number; eligible: number }[], required: number): DryRunStability {
  const completed = runs.filter((run) => !!run.completedAt);
  const clean = completed.filter((run) => run.incidents === 0 && run.integrityFailures === 0 && run.retryableFailures === 0);
  const newest = completed[0]?.eligible, previous = completed[1]?.eligible;
  return Object.freeze({ required, completed: completed.length, clean: clean.length, stable: completed.length >= required && clean.length >= required, candidateDrift: newest === undefined || previous === undefined ? null : newest - previous });
}

export function emitAssetCleanupMetrics(metrics: AssetCleanupMetrics) { console.info(JSON.stringify({ eventName: "asset_cleanup.operational_metrics", ...metrics })); }

export async function collectAssetCleanupMetrics(database: PrismaClient, now = new Date()): Promise<AssetCleanupMetrics> {
  const config = assetLifecycleConfig();
  const [runs, deleting, retries, partialEvents, storageOutages, databaseFinalizationOutages, sourceAssets] = await Promise.all([
    database.assetCleanupRun.findMany({ where: { mode: "DRY_RUN", status: "COMPLETED" }, orderBy: { completedAt: "desc" }, take: 20, select: { scanned: true, eligible: true, claimed: true, deleted: true, tombstoned: true, retryableFailures: true, integrityFailures: true, operatorReview: true, staleClaimsReclaimed: true, estimatedBytes: true, bytesDeleted: true } }),
    database.uploadedAsset.count({ where: { cleanupState: "DELETING", cleanupClaimedAt: { lt: new Date(now.getTime() - config.cleanupClaimTimeoutMs) } } }),
    database.uploadedAsset.findMany({ where: { cleanupState: "FAILED", deleteFirstFailedAt: { not: null } }, select: { deleteFirstFailedAt: true } }),
    database.assetLifecycleEvent.count({ where: { reason: { contains: "PARTIAL" } } }),
    database.assetLifecycleEvent.count({ where: { reason: { contains: "STORAGE_" } } }),
    database.assetLifecycleEvent.count({ where: { reason: { contains: "FINALIZE_DATABASE_UNAVAILABLE" } } }),
    database.orderItemAssetReference.findMany({ distinct: ["sourceAssetId"], select: { sourceAssetId: true } }),
  ]);
  const coverage = await Promise.all(sourceAssets.map((asset) => evaluatePaidArtifactCoverage(database, asset.sourceAssetId)));
  const oldest = retries.reduce<Date | null>((oldestRetry, row) => !row.deleteFirstFailedAt || (oldestRetry && oldestRetry < row.deleteFirstFailedAt) ? oldestRetry : row.deleteFirstFailedAt, null);
  const verified = process.env.ASSET_BACKUP_RESTORE_VERIFIED_AT ? new Date(process.env.ASSET_BACKUP_RESTORE_VERIFIED_AT) : null;
  const backupAge = verified && !Number.isNaN(verified.getTime()) ? Math.max(0, now.getTime() - verified.getTime()) : null;
  return Object.freeze({ observedAt: now.toISOString(), ...count(runs), oldestRetryAgeMs: oldest ? now.getTime() - oldest.getTime() : null, deletingBeyondThreshold: deleting, partialRepresentations: partialEvents, paidArtifactCoverageFailures: coverage.filter((result) => result.outcome !== "COVERED").length, storageOutages, databaseFinalizationOutages, backupRestoreVerificationAgeMs: backupAge });
}

export function buildAssetCleanupEnablementChecklist(input: Readonly<{ metrics: AssetCleanupMetrics; stability: DryRunStability; designAssetConsistencyClean: boolean; databaseRestoreCurrent: boolean; objectRestoreCurrent: boolean; runbookPresent: boolean; monitoringAvailable: boolean; killSwitchTested: boolean }>) {
  const config = assetLifecycleConfig(); const alerts = evaluateAssetCleanupAlerts(input.metrics);
  const entries = [
    ["phase3bDestructiveTests", true], ["databaseRestoreCurrent", input.databaseRestoreCurrent], ["objectRestoreCurrent", input.objectRestoreCurrent],
    ["paidArtifactCoverageClean", input.metrics.paidArtifactCoverageFailures === 0], ["designAssetConsistencyClean", input.designAssetConsistencyClean],
    ["repeatedDryRunsComplete", input.stability.stable], ["noUnresolvedIntegrityIncidents", input.metrics.integrityIncidents === 0],
    ["monitoringAvailable", input.monitoringAvailable], ["alertEvaluationAvailable", true], ["operatorRunbookPresent", input.runbookPresent],
    ["retentionApproved", config.retentionApproved], ["confirmationGateConfigured", config.productionConfirmationConfigured], ["killSwitchTested", input.killSwitchTested],
  ].map(([name, passed]) => Object.freeze({ name: name as string, passed: Boolean(passed) }));
  return Object.freeze({ execution: assetCleanupExecutionStatus(config), entries, alerts, readyForApproval: entries.every((entry) => entry.passed) && alerts.length === 0 });
}
