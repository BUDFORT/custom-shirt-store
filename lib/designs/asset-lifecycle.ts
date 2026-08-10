import "server-only";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { DesignError } from "./errors.ts";
import { compareAssetMembership } from "./asset-membership.ts";
import { assetLifecycleConfig, type AssetReconciliationMode } from "./lifecycle-config.ts";

export type AssetLifecycleMode = AssetReconciliationMode;
export const assetLifecycleMode = (env: Readonly<Record<string, string | undefined>> = process.env): AssetLifecycleMode => assetLifecycleConfig(env).reconciliation;

export type DesignAssetReport = {
  scanned: number;
  consistent: number;
  inconsistent: number;
  malformed: number;
  expectedRelationships: number;
  existingRelationships: number;
  proposedRelationships: number;
  duplicateLayerReferences: number;
  missingAssetReferences: number;
  ownershipMismatches: number;
  nonReadyAssets: number;
  nextCursor: string | null;
  designs: Array<{ designId: string; outcome: "CONSISTENT" | "INCONSISTENT" | "MALFORMED"; missing: string[]; extra: string[]; reasons: string[] }>;
};

export async function reportDesignAssetConsistency(database: PrismaClient, options: { cursor?: string; batchSize?: number } = {}): Promise<DesignAssetReport> {
  if (assetLifecycleMode() === "disabled") throw new DesignError("DESIGNS_DISABLED", "Asset lifecycle reporting is disabled.", 503);
  const batchSize = Math.min(Math.max(options.batchSize ?? 100, 1), 500);
  const rows = await database.design.findMany({
    orderBy: { id: "asc" }, take: batchSize + 1,
    ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}),
    select: { id: true, ownerKeyHash: true, configuration: true, assetMemberships: { select: { assetId: true } } },
  });
  const page = rows.slice(0, batchSize);
  const report: DesignAssetReport = { scanned: 0, consistent: 0, inconsistent: 0, malformed: 0, expectedRelationships: 0, existingRelationships: 0, proposedRelationships: 0, duplicateLayerReferences: 0, missingAssetReferences: 0, ownershipMismatches: 0, nonReadyAssets: 0, nextCursor: rows.length > batchSize ? page.at(-1)?.id ?? null : null, designs: [] };
  for (const row of page) {
    report.scanned++;
    try {
      const comparison = compareAssetMembership(row.configuration, row.assetMemberships.map((item) => item.assetId));
      report.expectedRelationships += comparison.expected.length;
      report.existingRelationships += comparison.actual.length;
      report.proposedRelationships += comparison.missing.length;
      report.duplicateLayerReferences += comparison.duplicateLayerReferences;
      const assets = comparison.expected.length ? await database.uploadedAsset.findMany({ where: { id: { in: comparison.expected } }, select: { id: true, ownerKeyHash: true, status: true, sha256: true } }) : [];
      const byId = new Map(assets.map((asset) => [asset.id, asset]));
      const reasons: string[] = [];
      for (const id of comparison.expected) {
        const asset = byId.get(id);
        if (!asset) { report.missingAssetReferences++; reasons.push("ASSET_MISSING"); continue; }
        if (asset.ownerKeyHash !== row.ownerKeyHash) { report.ownershipMismatches++; reasons.push("OWNER_MISMATCH"); }
        if (asset.status !== "READY" || !asset.sha256) { report.nonReadyAssets++; reasons.push("ASSET_NOT_VERIFIED"); }
      }
      const consistent = comparison.consistent && reasons.length === 0;
      if (consistent) report.consistent++; else report.inconsistent++;
      report.designs.push({ designId: row.id, outcome: consistent ? "CONSISTENT" : "INCONSISTENT", missing: comparison.missing, extra: comparison.extra, reasons: [...new Set(reasons)] });
    } catch {
      report.malformed++;
      report.designs.push({ designId: row.id, outcome: "MALFORMED", missing: [], extra: [], reasons: ["CONFIGURATION_MALFORMED"] });
    }
  }
  return report;
}

export async function dryRunDesignAssetBackfill(database: PrismaClient, options: { cursor?: string; batchSize?: number } = {}) {
  if (assetLifecycleMode() !== "dry_run") throw new DesignError("DESIGNS_DISABLED", "Design-asset backfill dry run is disabled.", 503);
  return reportDesignAssetConsistency(database, options);
}

export async function guardedDesignAssetBackfill(database: PrismaClient, options: { cursor?: string; batchSize?: number } = {}) {
  if (assetLifecycleMode() !== "repair") throw new DesignError("DESIGNS_DISABLED", "Design-asset backfill repair is disabled.", 503);
  const report = await reportDesignAssetConsistency(database, options);
  let membershipsCreated = 0;
  for (const design of report.designs) {
    if (design.outcome !== "INCONSISTENT" || design.reasons.length || !design.missing.length) continue;
    const created = await database.$transaction(async (tx) => {
      const current = await tx.design.findUnique({ where: { id: design.designId }, select: { configuration: true, assetMemberships: { select: { assetId: true } } } });
      if (!current) return 0;
      const comparison = compareAssetMembership(current.configuration, current.assetMemberships.map((item) => item.assetId));
      if (!comparison.missing.length) return 0;
      const assets = await tx.uploadedAsset.findMany({ where: { id: { in: comparison.expected } }, select: { id: true, status: true, sha256: true } });
      if (assets.length !== comparison.expected.length || assets.some((asset) => asset.status !== "READY" || !asset.sha256)) return 0;
      return (await tx.designAsset.createMany({ data: comparison.missing.map((assetId) => ({ designId: design.designId, assetId })), skipDuplicates: true })).count;
    });
    membershipsCreated += created;
  }
  return Object.freeze({ ...report, membershipsCreated, alreadyExistingMemberships: report.existingRelationships });
}
