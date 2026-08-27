/* eslint-disable @next/next/no-img-element */
import "server-only";
import { prisma } from "@/lib/prisma";
import { adminDesignSnapshot } from "@/lib/admin/orders/design-snapshot";
import { deriveProductionReadiness, type ArtifactState } from "@/lib/production-artifacts/domain";

const shortHash = (value: string) => `${value.slice(0, 8)}…${value.slice(-6)}`;
const previewableImageTypes = new Set(["image/png", "image/jpeg"]);

function paidAssetCount(value: unknown) {
  if (!value || typeof value !== "object" || !("assets" in value) || !Array.isArray(value.assets)) return 0;
  return new Set(value.assets.flatMap((asset) =>
    asset && typeof asset === "object" && "sha256" in asset && typeof asset.sha256 === "string" ? [asset.sha256] : [],
  )).size;
}

type Artifact = {
  id: string;
  sourceAssetId: string | null;
  status: string;
  fileName: string;
  contentType: string;
  byteSize: number | null;
  sha256: string;
};

type AssetReference = {
  id: string;
  sourceAssetId: string;
  sha256: string;
};

function layerStyle(layer: { x: number; y: number; width: number; height: number; rotation: number }) {
  return {
    left: `${layer.x}%`,
    top: `${layer.y}%`,
    width: `${layer.width}%`,
    height: `${layer.height}%`,
    transform: `rotate(${layer.rotation}deg)`,
  };
}

function artifactPreviewUrl(orderId: string, orderItemId: string, artifact: Artifact) {
  return `/api/admin/orders/${orderId}/items/${orderItemId}/artifacts/${artifact.id}?preview=1`;
}

function sourceArtworkUrl(orderId: string, orderItemId: string, sourceAssetId: string, preview = false) {
  return `/api/admin/orders/${orderId}/items/${orderItemId}/source-artwork/${sourceAssetId}${preview ? "?preview=1" : ""}`;
}

function previewUrlForLayer(orderId: string, orderItemId: string, assetId: string, productionArtifacts: Artifact[], assetReferences: AssetReference[], designAssets: Array<{ id: string; contentType: string }>) {
  const artifact = productionArtifacts.find((item) => item.sourceAssetId === assetId && item.status === "READY" && previewableImageTypes.has(item.contentType));
  if (artifact) return artifactPreviewUrl(orderId, orderItemId, artifact);
  const reference = assetReferences.find((item) => item.sourceAssetId === assetId);
  const designAsset = designAssets.find((item) => item.id === assetId);
  return reference && designAsset && previewableImageTypes.has(designAsset.contentType) ? sourceArtworkUrl(orderId, orderItemId, reference.sourceAssetId, true) : null;
}

function downloadRows(orderId: string, orderItemId: string, designAssets: Array<{ id: string; fileName: string; contentType: string }>, productionArtifacts: Artifact[], assetReferences: AssetReference[]) {
  const artifactRows = productionArtifacts.filter((artifact) => artifact.status === "READY").map((artifact) => ({
    key: `artifact-${artifact.id}`,
    fileName: artifact.fileName,
    contentType: artifact.contentType,
    byteSize: artifact.byteSize,
    sha256: artifact.sha256,
    status: artifact.status,
    href: `/api/admin/orders/${orderId}/items/${orderItemId}/artifacts/${artifact.id}`,
  }));
  const artifactAssetIds = new Set(productionArtifacts.flatMap((artifact) => artifact.status === "READY" && artifact.sourceAssetId ? [artifact.sourceAssetId] : []));
  const referenceRows = assetReferences.filter((reference) => !artifactAssetIds.has(reference.sourceAssetId)).map((reference) => {
    const asset = designAssets.find((item) => item.id === reference.sourceAssetId);
    return {
      key: `source-${reference.id}`,
      fileName: asset?.fileName ?? "Source artwork",
      contentType: asset?.contentType ?? "Unknown MIME type",
      byteSize: null,
      sha256: reference.sha256,
      status: "ORDER_REFERENCE",
      href: sourceArtworkUrl(orderId, orderItemId, reference.sourceAssetId),
    };
  });
  return [...artifactRows, ...referenceRows];
}

export async function AdminOrderDesigns({ orderId }: { orderId: string }) {
  const rows = await prisma.orderItem.findMany({
    where: { orderId, designId: { not: null } },
    select: {
      id: true,
      productNameSnapshot: true,
      designSnapshot: true,
      assetReferences: {
        select: { id: true, sourceAssetId: true, sha256: true, sourceDesignId: true, sourceDesignVersion: true, designSnapshotHash: true, logicalKey: true },
        orderBy: { createdAt: "asc" },
      },
      productionArtifacts: {
        where: { kind: "SOURCE_COPY" },
        select: { id: true, sourceAssetId: true, status: true, fileName: true, contentType: true, byteSize: true, sha256: true },
        orderBy: { createdAt: "asc" },
      },
      productVariant: { select: { customizationTemplate: { select: { printAreas: { select: { printAreaKey: true, normalizedBounds: true } } } } } },
    },
  });
  const designs = rows.flatMap((row) => {
    const printAreaBounds = Object.fromEntries((row.productVariant.customizationTemplate?.printAreas ?? []).map((area) => [area.printAreaKey, area.normalizedBounds]));
    const design = adminDesignSnapshot(row.designSnapshot, printAreaBounds);
    return design ? [{ ...row, design }] : [];
  });
  if (!designs.length) return null;
  const required = designs.reduce((sum, item) => sum + paidAssetCount(item.designSnapshot), 0);
  const states = designs.flatMap((item) => item.productionArtifacts.map((artifact) => artifact.status as ArtifactState));
  const readiness = deriveProductionReadiness(states, required);
  return <section className="admin-detail-section">
    <h2>Custom artwork</h2>
    <p><strong>Production readiness:</strong> {readiness}</p>
    {designs.map(({ id, productNameSnapshot, design, productionArtifacts, assetReferences }) => {
      const downloads = downloadRows(orderId, id, design.assets, productionArtifacts, assetReferences);
      return <article className="admin-design" key={id}>
      <h3>{productNameSnapshot}</h3>
      <p>Design {design.id} · Version {design.version}</p>
      <div className="admin-design-views">{design.views.map((view, viewIndex) => <section key={`${view.name}-${view.printAreaLabel}-${viewIndex}`}>
        <h4>{view.name} · {view.printAreaLabel}</h4>
        <div className="admin-design-canvas">{view.layers.map((layer, index) => {
          if (layer.type === "text") return <span className="admin-design-text-layer" key={`text-${index}-${layer.x}-${layer.y}`} style={{ ...layerStyle(layer), color: layer.color, textAlign: layer.textAlign, fontSize: `clamp(10px, ${Math.max(1, layer.fontSize / 10)}vw, ${Math.max(12, layer.fontSize)}px)` }}>{layer.text}</span>;
          const previewUrl = previewUrlForLayer(orderId, id, layer.assetId, productionArtifacts, assetReferences, design.assets);
          return previewUrl ? <img key={`${layer.assetId}-${layer.x}-${layer.y}`} src={previewUrl} alt={`${view.name} order-owned artwork preview`} style={layerStyle(layer)} /> : <span className="admin-artwork-unavailable" key={`${layer.assetId}-${layer.x}-${layer.y}`} style={layerStyle(layer)}>Artwork preview unavailable — source file can still be downloaded.</span>;
        })}</div>
      </section>)}</div>
      <h4>Order-owned source artwork</h4>
      {downloads.length ? <ul className="admin-source-artwork-list">{downloads.map((download) => <li key={download.key}>
        <div className="admin-source-artwork-meta">
          <strong>{download.fileName}</strong>
          <span>{download.contentType} · {download.byteSize === null ? "Size unavailable" : `${download.byteSize} bytes`} · {shortHash(download.sha256)} · {download.status}</span>
        </div>
        <a className="button button-dark admin-download-artwork" href={download.href}>Download Custom Artwork</a>
      </li>)}</ul> : <p>No uploaded source artwork is attached to this customized design.</p>}
    </article>;
    })}
  </section>;
}
