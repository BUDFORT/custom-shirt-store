export type AssetReconciliationMode = "disabled" | "dry_run" | "repair";
export type AssetCleanupMode = "disabled" | "dry_run" | "enabled";
export const ASSET_CLEANUP_PRODUCTION_CONFIRMATION = "I_UNDERSTAND_THIS_DELETES_SOURCE_ARTWORK";

const integer = (value: string | undefined, fallback: number, min: number, max: number) => {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new Error("Asset lifecycle configuration is unavailable.");
  return parsed;
};

export function assetLifecycleConfig(env: Readonly<Record<string, string | undefined>> = process.env) {
  const reconciliation = env.ASSET_RECONCILIATION ?? "disabled";
  const cleanup = env.ASSET_CLEANUP ?? "disabled";
  const legacyAdminDependency = env.ASSET_LEGACY_ADMIN_DEPENDENCY ?? "blocked";
  const retentionApproval = env.ASSET_RETENTION_APPROVAL ?? "pending";
  if (!(["disabled", "dry_run", "repair"] as const).includes(reconciliation as AssetReconciliationMode)) throw new Error("Asset lifecycle configuration is unavailable.");
  if (!(["disabled", "dry_run", "enabled"] as const).includes(cleanup as AssetCleanupMode)) throw new Error("Asset lifecycle configuration is unavailable.");
  if (legacyAdminDependency !== "blocked" && legacyAdminDependency !== "cutover") throw new Error("Asset lifecycle configuration is unavailable.");
  if (!( ["pending", "approved"] as const).includes(retentionApproval as "pending" | "approved")) throw new Error("Asset lifecycle configuration is unavailable.");
  const productionConfirmation = env.ASSET_CLEANUP_PRODUCTION_CONFIRMATION;
  if (cleanup === "enabled" && (env.NODE_ENV !== "production" || productionConfirmation !== ASSET_CLEANUP_PRODUCTION_CONFIRMATION)) throw new Error("Destructive cleanup production confirmation is unavailable.");
  return Object.freeze({
    reconciliation: reconciliation as AssetReconciliationMode,
    cleanup: cleanup as AssetCleanupMode,
    pendingSafetyGraceMs: integer(env.ASSET_PENDING_SAFETY_GRACE_HOURS, 24, 0, 168) * 3_600_000,
    readyUnusedGraceMs: integer(env.ASSET_READY_UNUSED_GRACE_DAYS, 60, 1, 3650) * 86_400_000,
    unpaidDesignRetentionMs: integer(env.ASSET_UNPAID_DESIGN_RETENTION_DAYS, 90, 1, 3650) * 86_400_000,
    checkoutIntentRetentionMs: integer(env.ASSET_CHECKOUT_INTENT_RETENTION_DAYS, 180, 1, 3650) * 86_400_000,
    paidSourceRetentionMs: integer(env.ASSET_PAID_SOURCE_RETENTION_DAYS, 30, 1, 36500) * 86_400_000,
    productionArtifactRetentionMs: integer(env.PRODUCTION_ARTIFACT_RETENTION_DAYS, 2555, 1, 36500) * 86_400_000,
    tombstoneRetentionMs: integer(env.ASSET_TOMBSTONE_RETENTION_DAYS, 365, 1, 36500) * 86_400_000,
    backupRetentionMs: integer(env.ASSET_BACKUP_RETENTION_DAYS, 90, 1, 36500) * 86_400_000,
    lifecycleAuditRetentionMs: integer(env.ASSET_LIFECYCLE_AUDIT_RETENTION_DAYS, 2555, 1, 36500) * 86_400_000,
    backupVerificationMaxAgeMs: integer(env.ASSET_BACKUP_VERIFICATION_MAX_AGE_DAYS, 90, 1, 3650) * 86_400_000,
    dryRunStabilityMinimum: integer(env.ASSET_DRY_RUN_STABILITY_MINIMUM, 3, 1, 20),
    legacyAdminDependency: legacyAdminDependency === "blocked",
    retentionApproved: retentionApproval === "approved",
    productionConfirmationConfigured: productionConfirmation === ASSET_CLEANUP_PRODUCTION_CONFIRMATION,
    cleanupClaimTimeoutMs: integer(env.ASSET_CLEANUP_CLAIM_TIMEOUT_MINUTES, 15, 1, 1440) * 60_000,
  });
}

/** There is deliberately no production destructive runner yet. This status is operator-facing only. */
export function assetCleanupExecutionStatus(config = assetLifecycleConfig()) {
  if (config.cleanup === "disabled") return Object.freeze({ state: "PAUSED" as const, mayStartDestructiveClaims: false, message: "Cleanup is paused; no new destructive claims may start." });
  if (config.cleanup === "dry_run") return Object.freeze({ state: "DRY_RUN" as const, mayStartDestructiveClaims: false, message: "Cleanup is reporting only; no destructive claims may start." });
  return Object.freeze({ state: "ARMED_NOT_IMPLEMENTED" as const, mayStartDestructiveClaims: false, message: "Confirmation is present, but no production destructive runner is implemented." });
}

/** A pause never creates a new claim; an already-owned atomic recovery either verifies safely or preserves retry state. */
export function assetCleanupPausePolicy(config = assetLifecycleConfig()) {
  return Object.freeze({ paused: config.cleanup === "disabled", mayStartNewClaims: false, inFlightDeleting: "finish_verified_atomic_recovery_or_preserve_retry_state" as const });
}
