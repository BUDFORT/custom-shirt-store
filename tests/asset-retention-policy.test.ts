import test from "node:test";
import assert from "node:assert/strict";
import { assetLifecycleConfig } from "../lib/designs/lifecycle-config.ts";

const day = 86_400_000;
test("approved initial retention policy is centralized at its exact boundaries", () => {
  const config = assetLifecycleConfig({ ASSET_RECONCILIATION: "dry_run", ASSET_CLEANUP: "disabled" });
  assert.equal(config.pendingSafetyGraceMs, 24 * 3_600_000);
  assert.equal(config.readyUnusedGraceMs, 60 * day);
  assert.equal(config.unpaidDesignRetentionMs, 90 * day);
  assert.equal(config.checkoutIntentRetentionMs, 180 * day);
  assert.equal(config.paidSourceRetentionMs, 30 * day);
  assert.equal(config.productionArtifactRetentionMs, 2555 * day);
  assert.equal(config.tombstoneRetentionMs, 365 * day);
  assert.equal(config.lifecycleAuditRetentionMs, 2555 * day);
  assert.equal(config.backupRetentionMs, 90 * day);
});

test("invalid approved-retention values fail closed", () => {
  assert.throws(() => assetLifecycleConfig({ ASSET_READY_UNUSED_GRACE_DAYS: "0" }), /configuration/);
  assert.throws(() => assetLifecycleConfig({ ASSET_PAID_SOURCE_RETENTION_DAYS: "31.5" }), /configuration/);
});
