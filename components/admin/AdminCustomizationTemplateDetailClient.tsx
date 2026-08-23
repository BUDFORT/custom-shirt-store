"use client";

import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";

type PrintArea = { id: string; key: string; displayName: string; surfaceKey: string; widthMm: number; heightMm: number; normalizedBounds: unknown; allowedLayerTypes: string[]; outputRequirements: unknown; safeZone: unknown; bleedZone: unknown };
type MockupSurface = { assetUrl: string | null; width?: number | null; height?: number | null; uploadedAt?: string | null };
type Template = { id: string; templateKey: string; version: number; displayName: string; printAreas: readonly PrintArea[]; productFamily: string; orientation: string; physicalWidthMm: number; physicalHeightMm: number; decorationMethod: string; customerMockups: unknown; products: readonly { id: string; name: string; slug: string }[]; variantOverrides: readonly { id: string; sku: string; productName: string; color: string; size: string }[]; createdAt: string };
type Props = { csrfToken: string; template: Template; editable: boolean; products: { id: string; name: string; slug: string; customizable: boolean; family: string; defaultTemplateId: string | null }[]; variants: { id: string; sku: string; color: string; size: string; productId: string; productName: string; productSlug: string; effectiveTemplateId: string | null; defaultTemplateId: string | null }[] };

function parseMockups(value: unknown) {
  const surfaces = value && typeof value === "object" && !Array.isArray(value) ? (value as { surfaces?: unknown }).surfaces : undefined;
  return surfaces && typeof surfaces === "object" && !Array.isArray(surfaces) ? (surfaces as Record<string, MockupSurface>) : {};
}

async function parseJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? "Request failed.");
  return body;
}

function SurfaceCard({ templateId, csrfToken, editable, surfaceKey, area, mockup, onSaved }: { templateId: string; csrfToken: string; editable: boolean; surfaceKey: "front" | "back"; area?: PrintArea; mockup: MockupSurface | undefined; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const preview = mockup?.assetUrl ? <Image src={mockup.assetUrl} alt={`${surfaceKey} mockup preview`} width={280} height={280} unoptimized style={{ width: "100%", height: "auto", maxWidth: 280, border: "1px solid #999" }} /> : <p className="admin-empty">No mockup configured.</p>;

  async function upload(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const form = new FormData(formEvent.currentTarget);
      form.set("csrfToken", csrfToken);
      form.set("surface", surfaceKey);
      await parseJson(await fetch(`/api/admin/customization/templates/${templateId}/mockups`, { method: "POST", body: form }));
      router.refresh();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await parseJson(await fetch(`/api/admin/customization/templates/${templateId}/mockups`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken, surface: surfaceKey }) }));
      router.refresh();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="admin-detail-section">
    <h3>{surfaceKey === "front" ? "Front" : "Back"}</h3>
    <p>{area ? `${area.displayName} · ${area.surfaceKey} · ${area.widthMm} × ${area.heightMm} mm` : "No matching print area found."}</p>
    {preview}
    {editable ? <form onSubmit={upload} className="stack">
      <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required />
      <input type="hidden" name="csrfToken" value={csrfToken} />
      <button className="button" disabled={busy} type="submit">{mockup?.assetUrl ? "Replace Mockup" : "Upload Mockup"}</button>
      <button className="button button-light" disabled={busy || !mockup?.assetUrl} type="button" onClick={() => void remove()}>Remove Mockup</button>
    </form> : null}
    {mockup?.uploadedAt ? <p className="admin-empty">Uploaded {mockup.uploadedAt}</p> : null}
    {error ? <p className="admin-alert" role="alert">{error}</p> : null}
  </section>;
}

export function AdminCustomizationTemplateDetailClient({ csrfToken, template, editable, products, variants }: Props) {
  const router = useRouter();
  const productOptions = useMemo(() => products.filter((product) => product.customizable && product.family === template.productFamily), [products, template.productFamily]);
  const surfaces = parseMockups(template.customerMockups);

  return <div>
    <section className="admin-detail-section">
      <h2>Mockups</h2>
      <div className="admin-grid" style={{ gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
        <SurfaceCard templateId={template.id} csrfToken={csrfToken} editable={editable} surfaceKey="front" area={template.printAreas.find((area) => area.surfaceKey.toUpperCase() === "FRONT")} mockup={surfaces.front} onSaved={() => router.refresh()} />
        <SurfaceCard templateId={template.id} csrfToken={csrfToken} editable={editable} surfaceKey="back" area={template.printAreas.find((area) => area.surfaceKey.toUpperCase() === "BACK")} mockup={surfaces.back} onSaved={() => router.refresh()} />
      </div>
      {editable ? null : <div className="admin-empty"><p>This template version is in use and is read-only.</p><p>To change mockups, create a new version from the Templates page and configure that editable copy.</p><Link className="button button-light" href="/admin/customization/templates/new">Create new version</Link></div>}
    </section>
    <section className="admin-detail-section">
      <h2>Print areas</h2>
      {template.printAreas.map((area) => <div key={area.id}><h3>{area.displayName}</h3><p>{area.key} · {area.surfaceKey} · {area.widthMm} × {area.heightMm} mm</p><p>Bounds: {JSON.stringify(area.normalizedBounds)}</p></div>)}
    </section>
    <section className="admin-detail-section">
      <h2>Assignments</h2>
      <h3>Product defaults</h3>
      {productOptions.length ? <ul>{productOptions.map((product) => <li key={product.id}><strong>{product.name}</strong> <span>{product.slug}</span></li>)}</ul> : <p className="admin-empty">No compatible customization-eligible products were found.</p>}
      <h3>Variant overrides</h3>
      {variants.length ? <ul>{variants.map((variant) => <li key={variant.id}><strong>{variant.sku}</strong> {variant.color} / {variant.size}</li>)}</ul> : <p className="admin-empty">No variants were found.</p>}
    </section>
  </div>;
}
