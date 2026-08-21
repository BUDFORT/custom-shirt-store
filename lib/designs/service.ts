import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { AssetStatus, DesignStatus } from "../generated/prisma/enums.ts";
import { prisma } from "../prisma.ts";
import type { ValidatedDesign } from "./types.ts";
import { DesignError, safeDesignError } from "./errors.ts";
import { parseAnyCanonicalDesign } from "./canonical.ts";
import { inspectArtwork } from "./validation.ts";
import { designAssetStorage } from "./storage/index.ts";
import { saveDesignTransaction, saveDesignV2Transaction } from "./save.ts";
import { finalAssetStorageKey } from "./lifecycle-keys.ts";

export const designService = {
  async initiateAsset(input: { fileName: string; contentType: string; byteSize: number; extension: string }, ownerKeyHash: string, ttlHours: number) {
    try {
      const token = randomUUID().replaceAll("-", "");
      const storageKey = `quarantine/${ownerKeyHash}/${token}.${input.extension}`;
      const asset = await prisma.uploadedAsset.create({ data: { storageKey, fileName: input.fileName, contentType: input.contentType, byteSize: input.byteSize, status: AssetStatus.PENDING, ownerKeyHash, expiresAt: new Date(Date.now() + ttlHours * 3600000) }, select: { id: true } });
      return { assetId: asset.id, uploadUrl: `/api/design-assets/${asset.id}/content`, completeUrl: `/api/design-assets/${asset.id}/complete` };
    } catch (error) { throw safeDesignError(error); }
  },
  async uploadAsset(assetId: string, ownerKeyHash: string, bytes: Buffer, contentType: string) {
    try {
      const asset = await prisma.uploadedAsset.findFirst({ where: { id: assetId, ownerKeyHash, status: AssetStatus.PENDING }, select: { storageKey: true, contentType: true, byteSize: true, expiresAt: true } });
      if (!asset || asset.expiresAt && asset.expiresAt <= new Date()) throw new DesignError("ASSET_UNAVAILABLE", "The artwork upload is unavailable or expired.", 404);
      if (contentType !== asset.contentType || bytes.length !== asset.byteSize) throw new DesignError("INVALID_REQUEST", "Artwork upload details do not match the initiated upload.", 400);
      const inspected = inspectArtwork(bytes, contentType);
      await designAssetStorage().write(asset.storageKey, { bytes: inspected.bytes, contentType });
      return { uploaded: true };
    } catch (error) { throw safeDesignError(error); }
  },
  async completeAsset(assetId: string, ownerKeyHash: string) {
    try {
      const asset = await prisma.uploadedAsset.findFirst({ where: { id: assetId, ownerKeyHash }, select: { id: true, status: true, storageKey: true, ownerKeyHash: true, contentType: true, byteSize: true, sha256: true, expiresAt: true } });
      if (!asset || asset.expiresAt && asset.expiresAt <= new Date()) throw new DesignError("ASSET_UNAVAILABLE", "The artwork upload is unavailable or expired.", 404);
      if (asset.status === AssetStatus.READY) {
        const head = await designAssetStorage().head(asset.storageKey);
        const hash = head?.sha256 ?? (head ? createHash("sha256").update((await designAssetStorage().read(asset.storageKey)).bytes).digest("hex") : null);
        if (!head || head.contentType !== asset.contentType || head.byteSize !== asset.byteSize || !asset.sha256 || hash !== asset.sha256) throw new DesignError("ASSET_UNAVAILABLE", "Artwork upload verification failed.", 409);
        return { assetId };
      }
      if (asset.status !== AssetStatus.PENDING) throw new DesignError("ASSET_UNAVAILABLE", "The artwork upload is unavailable.", 404);
      const stored = await designAssetStorage().read(asset.storageKey);
      if (stored.contentType !== asset.contentType) throw new DesignError("INVALID_REQUEST", "Artwork upload verification failed.", 400);
      const inspected = inspectArtwork(stored.bytes, stored.contentType);
      const readyKey = finalAssetStorageKey(asset);
      await prisma.uploadedAsset.updateMany({ where: { id: assetId, status: AssetStatus.PENDING, storageKey: asset.storageKey }, data: { byteSize: inspected.bytes.length, sha256: inspected.sha256, pixelWidth: inspected.width, pixelHeight: inspected.height } });
      await designAssetStorage().writeOnce(readyKey, { bytes: inspected.bytes, contentType: stored.contentType }, { sha256: inspected.sha256 });
      const head = await designAssetStorage().head(readyKey);
      if (!head || head.contentType !== stored.contentType || head.byteSize !== inspected.bytes.length || head.sha256 !== inspected.sha256) throw new DesignError("ASSET_UNAVAILABLE", "Artwork upload verification failed.", 409);
      const updated = await prisma.uploadedAsset.updateMany({ where: { id: assetId, status: AssetStatus.PENDING, sha256: inspected.sha256 }, data: { storageKey: readyKey, verifiedAt: new Date(), expiresAt: null, status: AssetStatus.READY } });
      if (updated.count !== 1) {
        const current = await prisma.uploadedAsset.findUnique({ where: { id: assetId }, select: { status: true, storageKey: true, sha256: true } });
        if (!current || current.status !== AssetStatus.READY || current.storageKey !== readyKey || current.sha256 !== inspected.sha256) throw new DesignError("ASSET_UNAVAILABLE", "Artwork completion could not be verified.", 409);
      }
      return { assetId };
    } catch (error) { throw safeDesignError(error); }
  },
  async saveDesign(input: Parameters<typeof saveDesignTransaction>[1]|Parameters<typeof saveDesignV2Transaction>[1], ownerKeyHash: string) {
    try { return "surfaces" in input ? await saveDesignV2Transaction(prisma, input, ownerKeyHash) : await saveDesignTransaction(prisma, input, ownerKeyHash); }
    catch (error) { throw safeDesignError(error); }
  },
};

export async function loadValidatedDesigns(ids: string[], ownerKeyHash?: string): Promise<Map<string, ValidatedDesign>> {
  if (!ids.length) return new Map();
  try {
    const rows = await prisma.design.findMany({ where: { id: { in: [...new Set(ids)] }, ...(ownerKeyHash ? { ownerKeyHash } : {}) }, select: { id: true, productId: true, productVariantId: true, version: true, status: true, configuration: true, designHash: true } });
    const assetIds = new Set<string>();
    const parsed = rows.map((row) => {
      if ((row.status !== DesignStatus.READY && row.status !== DesignStatus.LOCKED) || !row.designHash) return null;
      const configuration = parseAnyCanonicalDesign(row.configuration);
      for (const layer of (configuration.schemaVersion===1?[...configuration.views.front.layers,...configuration.views.back.layers]:configuration.surfaces.flatMap((surface)=>surface.layers)).filter((layer)=>layer.type==="artwork")) assetIds.add(layer.assetId);
      return { row, configuration };
    }).filter((value): value is NonNullable<typeof value> => Boolean(value));
    const assets = await prisma.uploadedAsset.findMany({ where: { id: { in: [...assetIds] }, status: AssetStatus.READY }, select: { id: true, fileName: true, contentType: true, sha256: true } });
    const byAsset = new Map(assets.map((asset) => [asset.id, asset]));
    const output = new Map<string, ValidatedDesign>();
    for (const value of parsed) {
      const needed = [...new Set((value.configuration.schemaVersion===1?[...value.configuration.views.front.layers,...value.configuration.views.back.layers]:value.configuration.surfaces.flatMap((surface)=>surface.layers)).filter((layer)=>layer.type==="artwork").map((layer) => layer.assetId))];
      if (needed.some((id) => !byAsset.get(id)?.sha256)) continue;
      output.set(value.row.id, { id: value.row.id, productId: value.row.productId, productVariantId: value.row.productVariantId, version: value.row.version, status: value.row.status as "READY" | "LOCKED", configuration: value.configuration, designHash: value.row.designHash!, assets: needed.map((id) => byAsset.get(id) as ValidatedDesign["assets"][number]) });
    }
    return output;
  } catch (error) { throw safeDesignError(error); }
}
