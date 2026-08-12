import "dotenv/config.js";
import readline from "node:readline/promises";
import os from "node:os";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { designAssetStorage } from "../lib/designs/storage/index.ts";
import { runAssetCleanup } from "../lib/designs/cleanup.ts";
import { reportDesignAssetConsistency } from "../lib/designs/asset-lifecycle.ts";
import { assessDryRunStability, collectAssetCleanupMetrics, evaluateAssetCleanupAlerts } from "../lib/designs/cleanup-operations.ts";
import { createRunnerBPlan, parseRunnerBArguments, confirmRunnerBRun, runnerBExitCode } from "../lib/designs/cleanup-production-cli.ts";
import { runProductionAssetCleanupRunnerB } from "../lib/designs/cleanup-production-runner.ts";

const print = value => console.log(JSON.stringify(value));
const args = parseRunnerBArguments(process.argv.slice(2));
if (!args.ok) { print({ status: "BLOCKED", reasons: [args.reason] }); process.exit(runnerBExitCode.BLOCKED); }
const env = process.env;
const basic = createRunnerBPlan({ env, backupCurrent: false, stabilityComplete: false, designAssetClean: false, paidCoverageClean: false, blockingAlerts: true, freshDryRun: { runId: "not-created", eligible: 0, estimatedEligibleBytes: 0 } });
// Do not connect, claim, or touch storage when environment-only gates are already blocked.
if (basic.state === "BLOCKED" && basic.reasons.some(reason => ["CLEANUP_NOT_ENABLED", "CONFIRMATION_MISSING", "NODE_ENV_NOT_PRODUCTION", "OPERATOR_LABEL_INVALID", "RETENTION_NOT_APPROVED", "CUSTOM_DESIGNS_DISABLED", "STORAGE_NOT_PRIVATE_S3"].includes(reason))) { print({ status: "BLOCKED", reasons: basic.reasons }); process.exit(runnerBExitCode.BLOCKED); }
if (!env.DATABASE_URL) { print({ status: "BLOCKED", reasons: ["DATABASE_UNAVAILABLE"] }); process.exit(runnerBExitCode.BLOCKED); }
const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
try {
  const now = new Date();
  const [metrics, consistency, runs] = await Promise.all([
    collectAssetCleanupMetrics(database, now), reportDesignAssetConsistency(database, { batchSize: 500 }),
    database.assetCleanupRun.findMany({ where: { mode: "DRY_RUN", status: "COMPLETED" }, orderBy: { completedAt: "desc" }, take: 3, select: { completedAt: true, incidents: true, integrityFailures: true, retryableFailures: true, eligible: true } }),
  ]);
  const stability = assessDryRunStability(runs, 3), alerts = evaluateAssetCleanupAlerts(metrics);
  const dryRun = await runAssetCleanup(database, { mode: "dry_run", batchSize: 1, now, allowEnabledDryRun: true });
  const plan = createRunnerBPlan({ env, backupCurrent: metrics.backupRestoreVerificationAgeMs !== null && metrics.backupRestoreVerificationAgeMs <= 90 * 86_400_000, stabilityComplete: stability.stable, designAssetClean: consistency.inconsistent === 0 && consistency.malformed === 0, paidCoverageClean: metrics.paidArtifactCoverageFailures === 0, blockingAlerts: alerts.length > 0, freshDryRun: { runId: dryRun.runId, eligible: dryRun.eligible, estimatedEligibleBytes: dryRun.estimatedEligibleBytes } });
  print({ status: plan.state, reasons: plan.reasons, cleanupMode: env.ASSET_CLEANUP ?? "disabled", operatorLabel: plan.operatorLabel, storageType: "private S3-compatible", retentionApproval: env.ASSET_RETENTION_APPROVAL === "approved" ? "PASS" : "FAIL", backupRestore: metrics.backupRestoreVerificationAgeMs === null ? "STALE" : "CURRENT", stability: stability.stable ? "PASS" : "FAIL", designAssetConsistency: plan.state === "READY" ? "PASS" : "FAIL", paidCoverage: metrics.paidArtifactCoverageFailures === 0 ? "PASS" : "FAIL", blockingAlerts: alerts.length, freshDryRun: plan.freshDryRun, limits: plan.limits, runId: plan.runId });
  if (plan.state !== "READY") process.exit(runnerBExitCode.BLOCKED);
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  let entered = null;
  try { entered = await prompt.question(`Production asset cleanup is READY. Type run ID ${plan.runId} to continue: `); } catch {} finally { prompt.close(); }
  if (!confirmRunnerBRun(entered, plan.runId)) { print({ status: "ABORTED", runId: plan.runId }); process.exit(runnerBExitCode.ABORTED); }
  const storage = designAssetStorage();
  const result = await runProductionAssetCleanupRunnerB(database, storage, { operatorLabel: plan.operatorLabel, freshDryRunId: dryRun.runId, preflightSummary: { reasons: plan.reasons, alerts: alerts.map(alert => alert.code) }, now, temporaryStorageRoot: path.join(os.tmpdir(), "threadform-runner-b"), mayContinue: () => process.env.ASSET_CLEANUP === "enabled" });
  if (result.state === "BUSY") { print({ status: "BLOCKED", reasons: ["LEASE_BUSY"] }); process.exit(runnerBExitCode.BLOCKED); }
  print({ status: result.report.integrityFailures || result.report.operatorReview ? "REVIEW_REQUIRED" : "SUCCESS", runId: result.report.runId, operatorLabel: plan.operatorLabel, scanned: result.report.scanned, eligible: result.report.eligible, claimed: result.report.claimed, verifiedDeleted: result.report.deleted, tombstoned: result.report.tombstoned, bytesDeleted: result.report.bytesDeleted, retryableFailures: result.report.retryableFailures, integrityIncidents: result.report.integrityFailures, operatorReview: result.report.operatorReview, nextCursor: result.report.nextCursor });
  process.exit(result.report.integrityFailures || result.report.operatorReview ? runnerBExitCode.REVIEW_REQUIRED : runnerBExitCode.SUCCESS);
} catch { print({ status: "FAILED" }); process.exit(runnerBExitCode.FAILED); } finally { await database.$disconnect(); }
