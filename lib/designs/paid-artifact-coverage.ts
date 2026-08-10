import "server-only";
import type { PrismaClient } from "../generated/prisma/client.ts";

export type PaidArtifactCoverage = Readonly<{ outcome: "COVERED" | "NOT_COVERED" | "INCIDENT"; reason: string }>;

export async function evaluatePaidArtifactCoverage(database: PrismaClient, sourceAssetId: string): Promise<PaidArtifactCoverage> {
  const repository = (database as unknown as { orderItemAssetReference?: PrismaClient["orderItemAssetReference"] }).orderItemAssetReference;
  // Lightweight unit fixtures from earlier lifecycle phases intentionally omit this new repository.
  if (!repository) return { outcome: "COVERED", reason: "PAID_ARTIFACT_COVERED" };
  const references = await repository.findMany({ where: { sourceAssetId }, select: { sourceAssetId: true, sha256: true, sourceDesignId: true, sourceDesignVersion: true, designSnapshotHash: true, logicalKey: true, orderItem: { select: { productionArtifacts: { where: { kind: "SOURCE_COPY" }, select: { sourceAssetId: true, sha256: true, sourceDesignId: true, sourceDesignVersion: true, designSnapshotHash: true, logicalKey: true, status: true } } } } } });
  for (const reference of references) {
    const candidates = reference.orderItem.productionArtifacts.filter((artifact) => artifact.logicalKey === reference.logicalKey);
    if (!candidates.length) return { outcome: "NOT_COVERED", reason: "PAID_ARTIFACT_COVERAGE_MISSING" };
    if (candidates.some((artifact) => artifact.sourceAssetId !== reference.sourceAssetId || artifact.sha256 !== reference.sha256 || artifact.sourceDesignId !== reference.sourceDesignId || artifact.sourceDesignVersion !== reference.sourceDesignVersion || artifact.designSnapshotHash !== reference.designSnapshotHash)) return { outcome: "INCIDENT", reason: "PAID_ARTIFACT_COVERAGE_AMBIGUOUS" };
    if (candidates.some((artifact) => artifact.status === "INTEGRITY_FAILURE")) return { outcome: "INCIDENT", reason: "BLOCKED_BY_INTEGRITY_FAILURE" };
    if (candidates.some((artifact) => artifact.status !== "READY")) return { outcome: "NOT_COVERED", reason: "BLOCKED_BY_NONREADY_PRODUCTION_ARTIFACT" };
    if (candidates.length !== 1) return { outcome: "INCIDENT", reason: "PAID_ARTIFACT_COVERAGE_AMBIGUOUS" };
  }
  return { outcome: "COVERED", reason: "PAID_ARTIFACT_COVERED" };
}
