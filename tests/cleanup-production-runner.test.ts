import test from "node:test";
import assert from "node:assert/strict";
import { ASSET_CLEANUP_PRODUCTION_CONFIRMATION } from "../lib/designs/lifecycle-config.ts";
import { evaluateProductionCleanupPreflight } from "../lib/designs/cleanup-production-runner.ts";
const ready = () => ({ env: { CUSTOM_DESIGNS: "enabled", DESIGN_STORAGE_DRIVER: "s3", NODE_ENV: "production", ASSET_CLEANUP: "enabled", ASSET_CLEANUP_PRODUCTION_CONFIRMATION, ASSET_RETENTION_APPROVAL: "approved" }, backupCurrent: true, stabilityComplete: true, designAssetClean: true, paidCoverageClean: true, blockingAlerts: false, explicitlyInvoked: true });
test("production preflight requires every safety gate", () => {
  assert.deepEqual(evaluateProductionCleanupPreflight(ready()), { state: "READY", reasons: [] });
  for (const change of [{ ASSET_CLEANUP: "dry_run" }, { ASSET_CLEANUP_PRODUCTION_CONFIRMATION: undefined }, { ASSET_RETENTION_APPROVAL: "pending" }]) assert.equal(evaluateProductionCleanupPreflight({ ...ready(), env: { ...ready().env, ...change } }).state, "BLOCKED");
  assert.match(evaluateProductionCleanupPreflight({ ...ready(), backupCurrent: false }).reasons.join(","), /BACKUP_STALE/);
  assert.match(evaluateProductionCleanupPreflight({ ...ready(), blockingAlerts: true }).reasons.join(","), /BLOCKING_ALERT/);
});
