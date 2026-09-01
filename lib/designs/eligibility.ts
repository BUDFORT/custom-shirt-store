import "server-only";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { parseAuthorizedCheckoutSnapshot } from "../payments/stripe/checkout-intent.ts";
import { assetLifecycleConfig } from "./lifecycle-config.ts";
import type { AssetEligibility } from "./lifecycle-types.ts";
import { evaluatePaidArtifactCoverage } from "./paid-artifact-coverage.ts";

const result = (assetId: string, outcome: AssetEligibility["outcome"], reason: AssetEligibility["reason"], estimatedBytes = 0): AssetEligibility => Object.freeze({ assetId, outcome, reason, estimatedBytes });
function orderSnapshotAssets(value: unknown) {
  if (!value || typeof value !== "object" || !("assets" in value) || !Array.isArray(value.assets)) throw new Error("malformed");
  return value.assets.map((asset) => {
    if (!asset || typeof asset !== "object" || !("id" in asset) || typeof asset.id !== "string") throw new Error("malformed");
    return asset.id;
  });
}
function mightReferenceAsset(value: unknown, assetId: string) { try { return JSON.stringify(value).includes(assetId); } catch { return true; } }

export function createAssetEligibilityService(database: PrismaClient, config = assetLifecycleConfig()) {
  return async function evaluate(assetId: string, now: Date): Promise<AssetEligibility> {
    const asset = await database.uploadedAsset.findUnique({ where: { id: assetId }, select: { id: true, status: true, byteSize: true, expiresAt: true, verifiedAt: true, createdAt: true, designMemberships: { select: { designId: true } } } });
    if (!asset) return result(assetId, "incident", "INCIDENT_ASSET_NOT_FOUND");
    const coverage = await evaluatePaidArtifactCoverage(database, assetId);
    if (coverage.outcome === "INCIDENT") return result(assetId, "incident", coverage.reason as AssetEligibility["reason"], asset.byteSize);
    if (coverage.outcome === "NOT_COVERED") return result(assetId, "blocked", coverage.reason as AssetEligibility["reason"], asset.byteSize);
    const artifacts = await database.productionArtifact.findMany({ where: { sourceAssetId: assetId }, select: { status: true, verifiedAt: true } });
    if (artifacts.some((artifact) => artifact.status === "INTEGRITY_FAILURE")) return result(assetId, "incident", "BLOCKED_BY_INTEGRITY_FAILURE", asset.byteSize);
    if (artifacts.some((artifact) => artifact.status !== "READY")) return result(assetId, "blocked", "BLOCKED_BY_NONREADY_PRODUCTION_ARTIFACT", asset.byteSize);
    if (asset.designMemberships.length) return result(assetId, "blocked", "BLOCKED_BY_DESIGN", asset.byteSize);
    const activeIntents = await database.checkoutIntent.findMany({
      where: { OR: [{ expiresAt: { gt: now }, status: { notIn: ["EXPIRED", "CANCELLED", "SESSION_CREATION_FAILED"] } }, { status: "PAYMENT_RECEIVED" }] },
      select: { snapshot: true },
    });
    for (const intent of activeIntents) {
      try {
        if (parseAuthorizedCheckoutSnapshot(intent.snapshot).lines.some((line) => line.designSnapshot?.assets.some((item) => item.id === assetId))) return result(assetId, "blocked", "BLOCKED_BY_ACTIVE_CHECKOUT", asset.byteSize);
      } catch { if (mightReferenceAsset(intent.snapshot, assetId)) return result(assetId, "incident", "INCIDENT_MALFORMED_SNAPSHOT", asset.byteSize); }
    }
    const orderItems = await database.orderItem.findMany({ where: { designId: { not: null } }, select: { designSnapshot: true } });
    let paidReference = false;
    for (const item of orderItems) {
      try { if (orderSnapshotAssets(item.designSnapshot).includes(assetId)) paidReference = true; }
      catch { if (mightReferenceAsset(item.designSnapshot, assetId)) return result(assetId, "incident", "INCIDENT_MALFORMED_SNAPSHOT", asset.byteSize); }
    }
    if (paidReference && coverage.outcome !== "COVERED") return result(assetId, "incident", "PAID_ARTIFACT_COVERAGE_MISSING" as AssetEligibility["reason"], asset.byteSize);
    if (paidReference && artifacts.length === 0) return result(assetId, "incident", "INCIDENT_MISSING_EXPECTED_RECORD", asset.byteSize);
    if (paidReference && config.legacyAdminDependency) return result(assetId, "blocked", "BLOCKED_BY_LEGACY_ADMIN_DEPENDENCY", asset.byteSize);
    if (paidReference) {
      const verifiedCopies = artifacts.filter((artifact) => artifact.status === "READY" && artifact.verifiedAt);
      if (!verifiedCopies.length || verifiedCopies.some((artifact) => now.getTime() < artifact.verifiedAt!.getTime() + config.paidSourceRetentionMs)) return result(assetId, "blocked", "BLOCKED_BY_GRACE_PERIOD", asset.byteSize);
    }
    if (asset.status === "PENDING") {
      if (!asset.expiresAt || now.getTime() < asset.expiresAt.getTime() + config.pendingSafetyGraceMs) return result(assetId, "blocked", "BLOCKED_BY_GRACE_PERIOD", asset.byteSize);
      return result(assetId, "eligible", "ELIGIBLE_EXPIRED_PENDING", asset.byteSize);
    }
    if (asset.status === "READY") {
      const readyAt = asset.verifiedAt ?? asset.createdAt;
      if (now.getTime() < readyAt.getTime() + config.readyUnusedGraceMs) return result(assetId, "blocked", "BLOCKED_BY_GRACE_PERIOD", asset.byteSize);
      return result(assetId, "eligible", "ELIGIBLE_READY_UNUSED_GRACE_ELAPSED", asset.byteSize);
    }
    return result(assetId, "incident", "INCIDENT_MISSING_EXPECTED_RECORD", asset.byteSize);
  };
}

export async function evaluateAssetDeletion(assetId: string, now: Date) {
  const { prisma } = await import("../prisma.ts");
  return createAssetEligibilityService(prisma)(assetId, now);
}
