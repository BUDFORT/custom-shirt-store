"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type PrintArea = { id: string; key: string; displayName: string; surfaceKey: string; widthMm: number; heightMm: number; normalizedBounds: unknown; allowedLayerTypes: string[]; outputRequirements: unknown; safeZone: unknown; bleedZone: unknown };
type Template = { id: string; templateKey: string; version: number; displayName: string; printAreas: readonly PrintArea[]; productFamily: string; orientation: string; physicalWidthMm: number; physicalHeightMm: number; decorationMethod: string; products: readonly { id: string; name: string; slug: string }[]; variantOverrides: readonly { id: string; sku: string; productName: string; color: string; size: string }[]; createdAt: string };

type Props = { csrfToken: string; template: Template; editable: boolean; products: { id: string; name: string; slug: string; customizable: boolean; family: string; defaultTemplateId: string | null }[]; variants: { id: string; sku: string; color: string; size: string; productId: string; productName: string; productSlug: string; effectiveTemplateId: string | null; defaultTemplateId: string | null }[] };

async function parseJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? "Request failed.");
  return body;
}

export function AdminCustomizationTemplateDetailClient({ csrfToken, template, editable, products, variants }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [areaKey, setAreaKey] = useState("front");
  const [displayName, setDisplayName] = useState("Front Print Area");
  const [surfaceKey, setSurfaceKey] = useState("FRONT");
  const [widthMm, setWidthMm] = useState("");
  const [heightMm, setHeightMm] = useState("");
  const [sortOrder, setSortOrder] = useState(String(template.printAreas.length));

  const productOptions = useMemo(() => products.filter((product) => product.customizable && product.family === template.productFamily), [products, template.productFamily]);

  async function post(path: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      await parseJson(await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken, ...(body as Record<string, unknown>) }) }));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function put(path: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      await parseJson(await fetch(path, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken, ...(body as Record<string, unknown>) }) }));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  return <div>{error ? <p className="admin-alert" role="alert">{error}</p> : null}
    <section className="admin-detail-section">
      <h2>Print areas</h2>
      {editable ? <form className="admin-detail-section" onSubmit={(event) => { event.preventDefault(); void post(`/api/admin/customization/templates/${template.id}/print-areas`, { printAreaKey: areaKey, displayName, surfaceKey, physicalWidthMm: widthMm, physicalHeightMm: heightMm, sortOrder }); }}>
        <h3>Add Print Area</h3>
        <label>Print area key<input value={areaKey} onChange={(e) => setAreaKey(e.target.value)} /></label>
        <label>Display name<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label>
        <label>Surface key<input value={surfaceKey} onChange={(e) => setSurfaceKey(e.target.value)} /></label>
        <label>Width mm<input value={widthMm} onChange={(e) => setWidthMm(e.target.value)} /></label>
        <label>Height mm<input value={heightMm} onChange={(e) => setHeightMm(e.target.value)} /></label>
        <label>Sort order<input value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} /></label>
        <button className="button" disabled={busy} type="submit">Add Print Area</button>
      </form> : <p className="admin-empty">This template version is in use and is read-only. Create a new version to change print areas.</p>}
      {template.printAreas.map((area) => <PrintAreaEditor key={area.id} editable={editable} busy={busy} templateId={template.id} area={area} onSave={put} />)}
    </section>
    <section className="admin-detail-section">
      <h2>Assignments</h2>
      <h3>Product defaults</h3>
      {productOptions.length ? <ul>{productOptions.map((product) => <li key={product.id}><ProductDefaultAssignment busy={busy} product={product} template={template} onSave={post} /></li>)}</ul> : <p className="admin-empty">No compatible customization-eligible products were found.</p>}
      <h3>Variant overrides</h3>
      {variants.length ? <ul>{variants.map((variant) => <li key={variant.id}><VariantAssignment busy={busy} template={template} variant={variant} onSave={post} /></li>)}</ul> : <p className="admin-empty">No variants were found.</p>}
    </section>
  </div>;
}

function PrintAreaEditor({ templateId, area, editable, busy, onSave }: { templateId: string; area: PrintArea; editable: boolean; busy: boolean; onSave: (path: string, body: unknown) => Promise<void> }) {
  const [printAreaKey, setPrintAreaKey] = useState(area.key);
  const [displayName, setDisplayName] = useState(area.displayName);
  const [surfaceKey, setSurfaceKey] = useState(area.surfaceKey);
  const [widthMm, setWidthMm] = useState(String(area.widthMm));
  const [heightMm, setHeightMm] = useState(String(area.heightMm));
  const [sortOrder, setSortOrder] = useState(String(0));
  if (!editable) return <div><h3>{area.displayName}</h3><p>{area.key} · {area.surfaceKey} · {area.widthMm} × {area.heightMm} mm</p><p>Allowed layers: {area.allowedLayerTypes.join(", ") || "None listed"}</p></div>;
  return <form className="admin-detail-section" onSubmit={(event) => { event.preventDefault(); void onSave(`/api/admin/customization/templates/${templateId}/print-areas/${area.id}`, { printAreaKey, displayName, surfaceKey, physicalWidthMm: widthMm, physicalHeightMm: heightMm, normalizedBounds: area.normalizedBounds, allowedLayerTypes: area.allowedLayerTypes, sortOrder }); }}>
    <h3>Edit Print Area</h3>
    <label>Print area key<input value={printAreaKey} onChange={(e) => setPrintAreaKey(e.target.value)} /></label>
    <label>Display name<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label>
    <label>Surface key<input value={surfaceKey} onChange={(e) => setSurfaceKey(e.target.value)} /></label>
    <label>Width mm<input value={widthMm} onChange={(e) => setWidthMm(e.target.value)} /></label>
    <label>Height mm<input value={heightMm} onChange={(e) => setHeightMm(e.target.value)} /></label>
    <label>Sort order<input value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} /></label>
    <button className="button" disabled={busy} type="submit">Save Print Area</button>
  </form>;
}

function ProductDefaultAssignment({ product, template, busy, onSave }: { product: { id: string; name: string; slug: string; customizable: boolean; family: string; defaultTemplateId: string | null }; template: Template; busy: boolean; onSave: (path: string, body: unknown) => Promise<void> }) {
  return <form onSubmit={(event) => { event.preventDefault(); void onSave(`/api/admin/customization/products/${product.id}/default-template`, { templateId: template.id }); }}>
    <strong>{product.name}</strong> <span>{product.slug}</span>
    <div>Current default: {product.defaultTemplateId ?? "Unassigned"}</div>
    <button className="button" disabled={busy} type="submit">Assign as Default</button>
  </form>;
}

function VariantAssignment({ variant, template, busy, onSave }: { variant: { id: string; sku: string; color: string; size: string; productId: string; productName: string; productSlug: string; effectiveTemplateId: string | null; defaultTemplateId: string | null }; template: Template; busy: boolean; onSave: (path: string, body: unknown) => Promise<void> }) {
  return <form onSubmit={(event) => { event.preventDefault(); void onSave(`/api/admin/customization/products/${variant.productId}/variants/${variant.id}/template`, { templateId: template.id }); }}>
    <strong>{variant.sku}</strong> {variant.color} / {variant.size}
    <div>Effective: {variant.effectiveTemplateId ?? variant.defaultTemplateId ?? "Unassigned"}</div>
    <button className="button" disabled={busy} type="submit">Assign Override</button>
    <button className="button button-light" disabled={busy} type="button" onClick={() => void onSave(`/api/admin/customization/products/${variant.productId}/variants/${variant.id}/template`, { templateId: null })}>Remove Override</button>
  </form>;
}
