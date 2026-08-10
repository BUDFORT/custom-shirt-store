export type AssetReconciliationMode = "disabled" | "dry_run" | "repair";
export type AssetCleanupMode = "disabled" | "dry_run";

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
  if (!(["disabled", "dry_run", "repair"] as const).includes(reconciliation as AssetReconciliationMode)) throw new Error("Asset lifecycle configuration is unavailable.");
  if (cleanup === "enabled") throw new Error("Destructive cleanup is not implemented in Phase 3A.");
  if (!(["disabled", "dry_run"] as const).includes(cleanup as AssetCleanupMode)) throw new Error("Asset lifecycle configuration is unavailable.");
  if (legacyAdminDependency !== "blocked" && legacyAdminDependency !== "cutover") throw new Error("Asset lifecycle configuration is unavailable.");
  return Object.freeze({
    reconciliation: reconciliation as AssetReconciliationMode,
    cleanup: cleanup as AssetCleanupMode,
    pendingSafetyGraceMs: integer(env.ASSET_PENDING_SAFETY_GRACE_HOURS, 24, 0, 168) * 3_600_000,
    readyUnusedGraceMs: integer(env.ASSET_READY_UNUSED_GRACE_DAYS, 30, 1, 3650) * 86_400_000,
    legacyAdminDependency: legacyAdminDependency === "blocked",
    cleanupClaimTimeoutMs: integer(env.ASSET_CLEANUP_CLAIM_TIMEOUT_MINUTES, 15, 1, 1440) * 60_000,
  });
}
