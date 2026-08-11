import test from "node:test";
import assert from "node:assert/strict";
import { ASSET_CLEANUP_PRODUCTION_CONFIRMATION, assetCleanupExecutionStatus, assetCleanupPausePolicy, assetLifecycleConfig } from "../lib/designs/lifecycle-config.ts";
import { assessDryRunStability, buildAssetCleanupEnablementChecklist, evaluateAssetCleanupAlerts, type AssetCleanupMetrics } from "../lib/designs/cleanup-operations.ts";

const metrics = (overrides: Partial<AssetCleanupMetrics> = {}): AssetCleanupMetrics => ({ observedAt: "2026-08-11T00:00:00.000Z", dryRuns: 3, candidates: 10, claimed: 0, deleted: 0, tombstoned: 0, retryableFailures: 0, integrityIncidents: 0, operatorReviewCases: 0, staleClaims: 0, eligibleBytes: 100, deletedBytes: 0, oldestRetryAgeMs: null, deletingBeyondThreshold: 0, partialRepresentations: 0, paidArtifactCoverageFailures: 0, storageOutages: 0, databaseFinalizationOutages: 0, backupRestoreVerificationAgeMs: 1, ...overrides });

test("enabled cleanup requires production plus the exact independent confirmation", () => {
  assert.throws(() => assetLifecycleConfig({ ASSET_CLEANUP: "enabled" }), /confirmation/);
  assert.throws(() => assetLifecycleConfig({ NODE_ENV: "development", ASSET_CLEANUP: "enabled", ASSET_CLEANUP_PRODUCTION_CONFIRMATION }), /confirmation/);
  const config = assetLifecycleConfig({ NODE_ENV: "production", ASSET_CLEANUP: "enabled", ASSET_CLEANUP_PRODUCTION_CONFIRMATION, ASSET_RETENTION_APPROVAL: "approved" });
  assert.equal(config.productionConfirmationConfigured, true);
  assert.deepEqual(assetCleanupExecutionStatus(config), { state: "ARMED_NOT_IMPLEMENTED", mayStartDestructiveClaims: false, message: "Confirmation is present, but no production destructive runner is implemented." });
});

test("disabled kill switch prevents every new destructive claim", () => {
  const status = assetCleanupExecutionStatus(assetLifecycleConfig({ ASSET_CLEANUP: "disabled" }));
  assert.equal(status.state, "PAUSED"); assert.equal(status.mayStartDestructiveClaims, false);
  assert.deepEqual(assetCleanupPausePolicy(assetLifecycleConfig({ ASSET_CLEANUP: "disabled" })), { paused: true, mayStartNewClaims: false, inFlightDeleting: "finish_verified_atomic_recovery_or_preserve_retry_state" });
});

test("alert evaluation fails closed for integrity, coverage, stuck state, partial state, and outages", () => {
  const codes = evaluateAssetCleanupAlerts(metrics({ integrityIncidents: 1, paidArtifactCoverageFailures: 1, deletingBeyondThreshold: 1, retryableFailures: 3, partialRepresentations: 1, storageOutages: 1, databaseFinalizationOutages: 1, backupRestoreVerificationAgeMs: null })).map((alert) => alert.code);
  assert.deepEqual(codes, ["INTEGRITY_INCIDENT", "PAID_ARTIFACT_COVERAGE", "STUCK_DELETING", "REPEATED_RETRY", "PARTIAL_REPRESENTATION", "BACKUP_VERIFICATION_STALE", "OBJECT_STORAGE_OUTAGE", "DATABASE_FINALIZATION_OUTAGE"]);
});

test("three clean dry runs are required and candidate drift is reported", () => {
  const stable = assessDryRunStability([{ completedAt: new Date(), incidents: 0, integrityFailures: 0, retryableFailures: 0, eligible: 9 }, { completedAt: new Date(), incidents: 0, integrityFailures: 0, retryableFailures: 0, eligible: 7 }, { completedAt: new Date(), incidents: 0, integrityFailures: 0, retryableFailures: 0, eligible: 7 }], 3);
  assert.equal(stable.stable, true); assert.equal(stable.candidateDrift, 2);
  assert.equal(assessDryRunStability([{ completedAt: new Date(), incidents: 1, integrityFailures: 0, retryableFailures: 0, eligible: 1 }], 3).stable, false);
});

test("checklist remains advisory and never enables a destructive runner", () => {
  const config = assetLifecycleConfig({ ASSET_CLEANUP: "disabled", ASSET_RETENTION_APPROVAL: "approved" });
  const checklist = buildAssetCleanupEnablementChecklist({ metrics: metrics(), stability: assessDryRunStability([{ completedAt: new Date(), incidents: 0, integrityFailures: 0, retryableFailures: 0, eligible: 1 }, { completedAt: new Date(), incidents: 0, integrityFailures: 0, retryableFailures: 0, eligible: 1 }, { completedAt: new Date(), incidents: 0, integrityFailures: 0, retryableFailures: 0, eligible: 1 }], config.dryRunStabilityMinimum), designAssetConsistencyClean: true, databaseRestoreCurrent: true, objectRestoreCurrent: true, runbookPresent: true, monitoringAvailable: true, killSwitchTested: true });
  assert.equal(checklist.execution.mayStartDestructiveClaims, false);
});
