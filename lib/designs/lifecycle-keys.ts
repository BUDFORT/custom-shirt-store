import { DesignError } from "./errors.ts";

const identifier = /^[A-Za-z0-9_-]{16,80}$/;
const owner = /^[a-f0-9]{64}$/;
export const artworkExtension = (contentType: string) => contentType === "image/png" ? "png" : contentType === "image/jpeg" ? "jpg" : contentType === "image/svg+xml" ? "svg" : null;

export function finalAssetStorageKey(asset: { id: string; ownerKeyHash: string | null; contentType: string }) {
  const extension = artworkExtension(asset.contentType);
  if (!identifier.test(asset.id) || !asset.ownerKeyHash || !owner.test(asset.ownerKeyHash) || !extension) throw new DesignError("ASSET_UNAVAILABLE", "Artwork storage identity is unavailable.", 409);
  return `ready/${asset.ownerKeyHash}/${asset.id}.${extension}`;
}
