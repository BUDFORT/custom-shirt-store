import test from "node:test";
import assert from "node:assert/strict";
import { ASSET_CLEANUP_PRODUCTION_CONFIRMATION } from "../lib/designs/lifecycle-config.ts";
import { confirmRunnerBRun, createRunnerBPlan, operatorLabel, parseRunnerBArguments, runnerBExitCode } from "../lib/designs/cleanup-production-cli.ts";

const base = () => ({ CUSTOM_DESIGNS: "enabled", DESIGN_STORAGE_DRIVER: "s3", NODE_ENV: "production", ASSET_CLEANUP: "enabled", ASSET_CLEANUP_PRODUCTION_CONFIRMATION, ASSET_RETENTION_APPROVAL: "approved", ASSET_CLEANUP_OPERATOR_LABEL: "primary-operator" });
const plan = (env = base()) => createRunnerBPlan({ env, backupCurrent: true, stabilityComplete: true, designAssetClean: true, paidCoverageClean: true, blockingAlerts: false, freshDryRun: { runId: "dry_123", eligible: 1, estimatedEligibleBytes: 123 } });
test("Runner-B validates explicit bounded operator identity and rejects CLI arguments", () => {
  assert.equal(operatorLabel(base()), "primary-operator"); assert.equal(operatorLabel({}), null); assert.equal(operatorLabel({ ASSET_CLEANUP_OPERATOR_LABEL: "bad label" }), null);
  assert.deepEqual(parseRunnerBArguments([]), { ok: true }); assert.deepEqual(parseRunnerBArguments(["--asset-id=x"]), { ok: false, reason: "UNSUPPORTED_ARGUMENTS" });
});
test("Runner-B preflight fails closed for every environment and operational gate", () => {
  assert.equal(plan().state, "READY");
  for (const env of [{ ...base(), ASSET_CLEANUP_PRODUCTION_CONFIRMATION: "wrong" }, { ...base(), ASSET_CLEANUP: "disabled" }, { ...base(), ASSET_RETENTION_APPROVAL: "pending" }, { ...base(), ASSET_CLEANUP_OPERATOR_LABEL: "" }]) assert.equal(plan(env).state, "BLOCKED");
  assert.equal(createRunnerBPlan({ env: base(), backupCurrent: false, stabilityComplete: false, designAssetClean: false, paidCoverageClean: false, blockingAlerts: true, freshDryRun: { runId: "dry", eligible: 0, estimatedEligibleBytes: 0 } }).state, "BLOCKED");
});
test("Runner-B run-ID confirmation distinguishes proceed and abort without a bypass", () => {
  assert.equal(confirmRunnerBRun("run_abc", "run_abc"), true); assert.equal(confirmRunnerBRun("wrong", "run_abc"), false); assert.equal(confirmRunnerBRun(undefined, "run_abc"), false);
  assert.deepEqual(runnerBExitCode, { SUCCESS: 0, BLOCKED: 2, ABORTED: 3, REVIEW_REQUIRED: 4, FAILED: 5 });
});
