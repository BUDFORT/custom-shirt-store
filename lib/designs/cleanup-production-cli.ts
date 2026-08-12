import "server-only";
import { randomUUID } from "node:crypto";
import { evaluateProductionCleanupPreflight, RUNNER_B_LIMITS, type ProductionPreflightReason } from "./cleanup-production-runner.ts";

export type RunnerBExit = "SUCCESS" | "BLOCKED" | "ABORTED" | "REVIEW_REQUIRED" | "FAILED";
export const runnerBExitCode: Record<RunnerBExit, number> = { SUCCESS: 0, BLOCKED: 2, ABORTED: 3, REVIEW_REQUIRED: 4, FAILED: 5 };
export function operatorLabel(env: Record<string, string | undefined>): string | null {
  const value = env.ASSET_CLEANUP_OPERATOR_LABEL?.trim() ?? "";
  return /^[a-z][a-z0-9-]{2,63}$/i.test(value) ? value : null;
}
export function parseRunnerBArguments(args: readonly string[]) { return args.length === 0 ? Object.freeze({ ok: true as const }) : Object.freeze({ ok: false as const, reason: "UNSUPPORTED_ARGUMENTS" }); }
export function createRunnerBPlan(input: Readonly<{ env: Record<string, string | undefined>; backupCurrent: boolean; stabilityComplete: boolean; designAssetClean: boolean; paidCoverageClean: boolean; blockingAlerts: boolean; freshDryRun: { runId: string; eligible: number; estimatedEligibleBytes: number } }>) {
  const label = operatorLabel(input.env);
  const preflight = evaluateProductionCleanupPreflight({ env: input.env, backupCurrent: input.backupCurrent, stabilityComplete: input.stabilityComplete, designAssetClean: input.designAssetClean, paidCoverageClean: input.paidCoverageClean, blockingAlerts: input.blockingAlerts, explicitlyInvoked: true });
  const reasons = [...preflight.reasons, ...(label ? [] : ["OPERATOR_LABEL_INVALID"] as const)];
  return Object.freeze({ state: reasons.length ? "BLOCKED" as const : "READY" as const, reasons: reasons as readonly (ProductionPreflightReason | "OPERATOR_LABEL_INVALID")[], operatorLabel: label, runId: `runner_b_${randomUUID().replaceAll("-", "")}`, freshDryRun: input.freshDryRun, limits: RUNNER_B_LIMITS });
}
export function confirmRunnerBRun(input: string | null | undefined, runId: string) { return input?.trim() === runId; }
