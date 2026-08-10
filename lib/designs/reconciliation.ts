import "server-only";
import { createHash } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { DesignAssetStorage, StoredArtworkHead } from "./storage/contracts.ts";
import { assetLifecycleConfig } from "./lifecycle-config.ts";
import { finalAssetStorageKey } from "./lifecycle-keys.ts";
import type { StorageInspection } from "./lifecycle-types.ts";
import { createAssetEligibilityService } from "./eligibility.ts";

type AssetRow = { id: string; status: "PENDING" | "READY" | "REJECTED"; storageKey: string; ownerKeyHash: string | null; contentType: string; byteSize: number; sha256: string | null; expiresAt: Date | null };
const inspection = (assetId: string, code: StorageInspection["code"], outcome: StorageInspection["outcome"], finalKey: string, quarantineDuplicate = false): StorageInspection => Object.freeze({ assetId, code, outcome, finalKey, quarantineDuplicate });

async function verifiedHead(storage: DesignAssetStorage, key: string): Promise<StoredArtworkHead | null> {
  const head = await storage.head(key);
  if (!head || head.sha256) return head;
  const value = await storage.read(key);
  return { contentType: value.contentType, byteSize: value.bytes.length, sha256: createHash("sha256").update(value.bytes).digest("hex") };
}

function isTransientConflict(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}

async function repairPendingAsset(database: PrismaClient, asset: AssetRow, finalKey: string, now: Date) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await database.uploadedAsset.updateMany({ where: { id: asset.id, status: "PENDING", storageKey: asset.storageKey, sha256: asset.sha256 }, data: { status: "READY", storageKey: finalKey, verifiedAt: now, expiresAt: null } });
    } catch (error) {
      if (!isTransientConflict(error) || attempt === 2) throw error;
    }
  }
  throw new Error("Unreachable reconciliation retry state.");
}

export async function inspectAssetStorage(storage: DesignAssetStorage, asset: AssetRow): Promise<StorageInspection> {
  const finalKey = asset.status === "READY" ? asset.storageKey : finalAssetStorageKey(asset);
  const final = await verifiedHead(storage, finalKey);
  const quarantine = asset.status === "PENDING" ? await storage.head(asset.storageKey) : null;
  if (asset.status === "READY") {
    if (!final) return inspection(asset.id, "READY_OBJECT_MISSING", "incident", finalKey);
    if (final.contentType !== asset.contentType || final.byteSize !== asset.byteSize) return inspection(asset.id, "READY_TYPE_SIZE_MISMATCH", "incident", finalKey);
    if (!asset.sha256 || final.sha256 !== asset.sha256) return inspection(asset.id, "READY_CHECKSUM_MISMATCH", "incident", finalKey);
    return inspection(asset.id, quarantine ? "READY_QUARANTINE_DUPLICATE" : "READY_MATCH", quarantine ? "observed" : "consistent", finalKey, Boolean(quarantine));
  }
  if (!final) return inspection(asset.id, quarantine ? "PENDING_QUARANTINE_PRESENT" : "PENDING_NEITHER_PRESENT", "observed", finalKey, Boolean(quarantine));
  if (!asset.sha256) return inspection(asset.id, "PENDING_FINAL_UNVERIFIABLE", "incident", finalKey, Boolean(quarantine));
  if (final.contentType !== asset.contentType || final.byteSize !== asset.byteSize || final.sha256 !== asset.sha256) return inspection(asset.id, "PENDING_FINAL_MISMATCH", "incident", finalKey, Boolean(quarantine));
  return inspection(asset.id, quarantine ? "PENDING_FINAL_AND_QUARANTINE_MATCH_REPAIRABLE" : "PENDING_FINAL_MATCH_REPAIRABLE", "repairable", finalKey, Boolean(quarantine));
}

export function createAssetReconciliationService(database: PrismaClient, storage: DesignAssetStorage, config = assetLifecycleConfig()) {
  const evaluate = createAssetEligibilityService(database, config);
  return {
    async inspect(assetId: string, now: Date) {
      const asset = await database.uploadedAsset.findUnique({ where: { id: assetId }, select: { id: true, status: true, storageKey: true, ownerKeyHash: true, contentType: true, byteSize: true, sha256: true, expiresAt: true } });
      if (!asset) return null;
      return { eligibility: await evaluate(assetId, now), storage: await inspectAssetStorage(storage, asset) };
    },
    async reconcileBatch(options: { cursor?: string; batchSize?: number; now: Date }) {
      if (config.reconciliation === "disabled") throw new Error("Asset reconciliation is disabled.");
      const batchSize = Math.min(Math.max(options.batchSize ?? 100, 1), 500);
      const rows = await database.uploadedAsset.findMany({ orderBy: { id: "asc" }, take: batchSize + 1, ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}), select: { id: true, status: true, storageKey: true, ownerKeyHash: true, contentType: true, byteSize: true, sha256: true, expiresAt: true } });
      const page = rows.slice(0, batchSize);
      const summary = { scanned: 0, pending: 0, pendingByAge: { unexpired: 0, safetyGrace: 0, expired: 0 }, readyUnreferenced: 0, eligible: 0, estimatedBytesEligible: 0, repairable: 0, repairsPerformed: 0, artifactProtected: 0, blockedByReason: {} as Record<string, number>, incidentsByReason: {} as Record<string, number>, storageByCode: {} as Record<string, number>, nextCursor: rows.length > batchSize ? page.at(-1)?.id ?? null : null };
      for (const asset of page) {
        summary.scanned++; if (asset.status === "PENDING") { summary.pending++; if (!asset.expiresAt || asset.expiresAt > options.now) summary.pendingByAge.unexpired++; else if (asset.expiresAt.getTime() + config.pendingSafetyGraceMs > options.now.getTime()) summary.pendingByAge.safetyGrace++; else summary.pendingByAge.expired++; }
        const eligibility = await evaluate(asset.id, options.now);
        summary.blockedByReason[eligibility.reason] = (summary.blockedByReason[eligibility.reason] ?? 0) + (eligibility.outcome === "blocked" ? 1 : 0);
        summary.incidentsByReason[eligibility.reason] = (summary.incidentsByReason[eligibility.reason] ?? 0) + (eligibility.outcome === "incident" ? 1 : 0);
        if (eligibility.outcome === "eligible") { summary.eligible++; summary.estimatedBytesEligible += eligibility.estimatedBytes; }
        if (asset.status === "READY" && (eligibility.outcome === "eligible" || eligibility.reason === "BLOCKED_BY_GRACE_PERIOD")) summary.readyUnreferenced++;
        if (eligibility.reason === "BLOCKED_BY_NONREADY_PRODUCTION_ARTIFACT" || eligibility.reason === "BLOCKED_BY_INTEGRITY_FAILURE") summary.artifactProtected++;
        const storageState = await inspectAssetStorage(storage, asset);
        summary.storageByCode[storageState.code] = (summary.storageByCode[storageState.code] ?? 0) + 1;
        if (storageState.outcome === "incident") summary.incidentsByReason.INCIDENT_STORAGE_MISMATCH = (summary.incidentsByReason.INCIDENT_STORAGE_MISMATCH ?? 0) + 1;
        if (storageState.outcome === "repairable") {
          summary.repairable++;
          if (config.reconciliation === "repair") {
            const updated = await repairPendingAsset(database, asset, storageState.finalKey, options.now);
            summary.repairsPerformed += updated.count;
          }
        }
      }
      return summary;
    },
  };
}
