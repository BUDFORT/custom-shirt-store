import "server-only";
import { AssetStatus, DesignStatus, ProductStatus, VariantStatus } from "../generated/prisma/enums.ts";
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { DesignError } from "./errors.ts";
import { canonicalDesign } from "./canonical.ts";
import { assetIdsFromConfiguration, compareAssetMembership } from "./asset-membership.ts";
import { hashDesign } from "./validation.ts";
import type { SaveDesignInput } from "./types.ts";

const json = (value: unknown) => value as Prisma.InputJsonValue;

export async function saveDesignTransaction(database: PrismaClient, input: SaveDesignInput, ownerKeyHash: string) {
  const configuration = canonicalDesign(input.views);
  const { assetIds } = assetIdsFromConfiguration(configuration);
  return database.$transaction(async (tx) => {
    const variant = await tx.productVariant.findUnique({
      where: { id: input.variantId },
      select: { id: true, status: true, product: { select: { id: true, status: true, customizationEligible: true } } },
    });
    const assets = await tx.uploadedAsset.findMany({
      where: { id: { in: assetIds }, ownerKeyHash, status: AssetStatus.READY },
      select: { id: true, sha256: true },
    });
    if (!variant || variant.product.id !== input.productId || variant.status !== VariantStatus.ACTIVE || variant.product.status !== ProductStatus.ACTIVE || !variant.product.customizationEligible) {
      throw new DesignError("DESIGN_UNAVAILABLE", "This product variant cannot be customized.", 409);
    }
    if (assets.length !== assetIds.length || assets.some((asset) => !asset.sha256)) {
      throw new DesignError("ASSET_UNAVAILABLE", "Upload and verify every artwork file before saving.", 409);
    }
    const hashes = Object.fromEntries(assets.map((asset) => [asset.id, asset.sha256!]));
    const designHash = hashDesign(input.productId, input.variantId, configuration, hashes);
    const existing = await tx.design.findFirst({
      where: { ownerKeyHash, designHash, status: { in: [DesignStatus.READY, DesignStatus.LOCKED] } },
      select: { id: true, version: true, configuration: true, assetMemberships: { select: { assetId: true } } },
    });
    if (existing) {
      const membership = compareAssetMembership(existing.configuration, existing.assetMemberships.map((item) => item.assetId));
      if (!membership.consistent || JSON.stringify(existing.configuration) !== JSON.stringify(configuration)) {
        throw new DesignError("DESIGN_UNAVAILABLE", "The saved design failed an integrity check.", 409);
      }
      return { designId: existing.id, version: existing.version };
    }
    const created = await tx.design.create({
      data: { productId: input.productId, productVariantId: input.variantId, status: DesignStatus.READY, configuration: json(configuration), version: 1, ownerKeyHash, designHash, printSchemaVersion: 1 },
      select: { id: true, version: true },
    });
    await tx.designAsset.createMany({ data: assetIds.map((assetId) => ({ designId: created.id, assetId })), skipDuplicates: true });
    const memberships = await tx.designAsset.findMany({ where: { designId: created.id }, select: { assetId: true } });
    if (!compareAssetMembership(configuration, memberships.map((item) => item.assetId)).consistent) {
      throw new DesignError("DESIGN_UNAVAILABLE", "The saved design failed an integrity check.", 409);
    }
    return { designId: created.id, version: created.version };
  }, { isolationLevel: "Serializable" });
}
