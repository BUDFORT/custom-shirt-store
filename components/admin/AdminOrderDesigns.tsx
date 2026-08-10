/* eslint-disable @next/next/no-img-element */
import "server-only";
import { prisma } from "@/lib/prisma";
import { adminDesignSnapshot } from "@/lib/admin/orders/design-snapshot";
import { deriveProductionReadiness, type ArtifactState } from "@/lib/production-artifacts/domain";

const shortHash = (value: string) => `${value.slice(0, 8)}…${value.slice(-6)}`;

function paidAssetCount(value: unknown) {
  if (!value || typeof value !== "object" || !("assets" in value) || !Array.isArray(value.assets)) return 0;
  return new Set(value.assets.flatMap((asset) =>
    asset && typeof asset === "object" && "sha256" in asset && typeof asset.sha256 === "string" ? [asset.sha256] : [],
  )).size;
}

export async function AdminOrderDesigns({ orderId }: { orderId: string }) {
  const rows = await prisma.orderItem.findMany({
    where: { orderId, designId: { not: null } },
    select: {
      id: true,
      productNameSnapshot: true,
      designSnapshot: true,
      productionArtifacts: {
        where: { kind: "SOURCE_COPY" },
        select: { id: true, sourceAssetId: true, status: true, fileName: true, contentType: true, byteSize: true, sha256: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  const designs = rows.flatMap((row) => {
    const design = adminDesignSnapshot(row.designSnapshot);
    return design ? [{ ...row, design }] : [];
  });
  if (!designs.length) return null;
  const required = designs.reduce((sum, item) => sum + paidAssetCount(item.designSnapshot), 0);
  const states = designs.flatMap((item) => item.productionArtifacts.map((artifact) => artifact.status as ArtifactState));
  const readiness = deriveProductionReadiness(states, required);
  return <section className="admin-detail-section">
    <h2>Custom artwork</h2>
    <p><strong>Production readiness:</strong> {readiness}</p>
    {designs.map(({ id, productNameSnapshot, design, productionArtifacts }) => <article className="admin-design" key={id}>
      <h3>{productNameSnapshot}</h3>
      <p>Design {design.id} · Version {design.version}</p>
      <div className="admin-design-views">{design.views.map((view) => <section key={view.name}>
        <h4>{view.name} · {view.printAreaLabel}</h4>
        <div className="admin-design-canvas">{view.layers.map((layer) => { const artifact=productionArtifacts.find((item)=>item.sourceAssetId===layer.assetId); return artifact?.status==="READY"&&["image/png","image/jpeg"].includes(artifact.contentType)?<img key={`${layer.assetId}-${layer.x}-${layer.y}`} src={`/api/admin/orders/${orderId}/items/${id}/artifacts/${artifact.id}?preview=1`} alt={`${view.name} order-owned artwork preview`} style={{ left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.width}%`, height: `${layer.height}%` }} />:<span className="admin-artwork-unavailable" key={`${layer.assetId}-${layer.x}-${layer.y}`}>Order-owned artwork preview unavailable.</span>; })}</div>
      </section>)}</div>
      <h4>Order-owned source artwork</h4>
      {productionArtifacts.length ? <ul>{productionArtifacts.map((artifact) => <li key={artifact.id}>
        {artifact.fileName} · {artifact.contentType} · {artifact.byteSize === null ? "Size pending" : `${artifact.byteSize} bytes`} · {shortHash(artifact.sha256)} · <strong>{artifact.status}</strong>
        {artifact.status === "READY" && <> · <a href={`/api/admin/orders/${orderId}/items/${id}/artifacts/${artifact.id}`}>Download order-owned source artwork</a></>}
      </li>)}</ul> : <p>Order-owned artwork has not been created; the legacy source remains available during shadow rollout.</p>}
    </article>)}
  </section>;
}
