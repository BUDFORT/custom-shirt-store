import "server-only";
import { designSnapshotHash, sourceLogicalKey } from "./domain.ts";
import type { CheckoutIntentSnapshotV1 } from "../payments/stripe/checkout-intent.ts";

export type PaidAssetReference = Readonly<{ sourceAssetId: string; sha256: string; sourceDesignId: string; sourceDesignVersion: number; designSnapshotHash: string; logicalKey: string }>;

export function paidAssetReferences(line: CheckoutIntentSnapshotV1["items"][number]): PaidAssetReference[] {
  if (!line.designId || !line.designSnapshot || line.designSnapshot.designId !== line.designId || !Number.isInteger(line.designSnapshot.version) || !line.designSnapshot.designHash || !Array.isArray(line.designSnapshot.assets)) throw new Error("PAID_SNAPSHOT_MALFORMED");
  const references = new Map<string, PaidAssetReference>();
  for (const asset of line.designSnapshot.assets) {
    if (!asset || !asset.id || !asset.sha256 || !asset.contentType || !asset.fileName) throw new Error("PAID_SNAPSHOT_MALFORMED");
    const value: PaidAssetReference = { sourceAssetId: asset.id, sha256: asset.sha256, sourceDesignId: line.designSnapshot.designId, sourceDesignVersion: line.designSnapshot.version, designSnapshotHash: designSnapshotHash(line.designSnapshot), logicalKey: sourceLogicalKey(asset.id, asset.sha256) };
    references.set(`${value.sourceAssetId}:${value.sha256}`, value);
  }
  return [...references.values()].sort((left, right) => left.logicalKey.localeCompare(right.logicalKey));
}
