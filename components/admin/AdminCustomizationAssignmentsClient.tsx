"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Template = { id: string; templateKey: string; version: number; displayName: string; productFamily: string };
type AuditRow = { productId: string; productName: string; productFamily: string; variantId: string; sku: string; color: string; size: string; source: "VARIANT_OVERRIDE" | "PRODUCT_DEFAULT" | "UNASSIGNED"; template: { id: string; key: string; version: number; displayName: string; productFamily: string } | null };

type Props = { csrfToken: string; templates: Template[]; rows: AuditRow[] };

async function parseJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? "Request failed.");
  return body;
}

export function AdminCustomizationAssignmentsClient({ csrfToken, templates, rows }: Props) {
  const router = useRouter();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const productRows = useMemo(() => {
    const map = new Map<string, AuditRow>();
    for (const row of rows) if (!map.has(row.productId)) map.set(row.productId, row);
    return [...map.values()];
  }, [rows]);
  const compatibleTemplatesByFamily = useMemo(() => {
    const map = new Map<string, Template[]>();
    for (const template of templates) {
      const list = map.get(template.productFamily);
      if (list) list.push(template);
      else map.set(template.productFamily, [template]);
    }
    return map;
  }, [templates]);

  async function submit(path: string, body: unknown, key: string) {
    setBusyKey(key);
    setError(null);
    try {
      await parseJson(await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken, ...(body as Record<string, unknown>) }) }));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusyKey(null);
    }
  }

  return <div className="admin-stack">{error ? <p className="admin-alert" role="alert">{error}</p> : null}<section className="admin-detail-section"><h2>Product defaults</h2>{productRows.length ? <ul>{productRows.map((row) => { const compatibleTemplates = compatibleTemplatesByFamily.get(row.productFamily) ?? []; return <li key={row.productId}><form onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const templateId = (form.elements.namedItem("templateId") as HTMLSelectElement).value; void submit(`/api/admin/customization/products/${row.productId}/default-template`, { templateId }, `product:${row.productId}`); }}><strong>{row.productName}</strong><div>Product family: {row.productFamily}</div><div>Current default: {row.source === "PRODUCT_DEFAULT" && row.template ? `${row.template.displayName} · ${row.template.key} v${row.template.version}` : "Unassigned or overridden"}</div><label>Compatible templates<select name="templateId" defaultValue="">{compatibleTemplates.length ? <><option value="">Choose a compatible template</option>{compatibleTemplates.map((template) => <option key={template.id} value={template.id}>{template.displayName} · {template.templateKey} v{template.version}</option>)}</> : <option value="">No compatible templates available for this product family</option>}</select></label><button className="button" disabled={busyKey === `product:${row.productId}`} type="submit">Assign default</button></form></li>; })}</ul> : <p className="admin-empty">No products are available.</p>}</section><section className="admin-detail-section"><h2>Variant overrides</h2>{rows.length ? <ul>{rows.map((row) => { const compatibleTemplates = compatibleTemplatesByFamily.get(row.productFamily) ?? []; return <li key={row.variantId}><form onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const templateId = (form.elements.namedItem("templateId") as HTMLSelectElement).value; void submit(`/api/admin/customization/products/${row.productId}/variants/${row.variantId}/template`, { templateId }, `variant:${row.variantId}`); }}><strong>{row.sku}</strong> <span>{row.color} / {row.size}</span><div>Product family: {row.productFamily}</div><div>Resolution: {row.source} · {row.template ? `${row.template.displayName} · ${row.template.key} v${row.template.version}` : "Unassigned"}</div><div>{row.source === "VARIANT_OVERRIDE" ? "VARIANT OVERRIDE" : "PRODUCT DEFAULT"}{row.source === "VARIANT_OVERRIDE" && row.template ? `: ${row.template.displayName}` : ""}</div><label>Compatible templates<select name="templateId" defaultValue=""><option value="">Remove override</option>{compatibleTemplates.map((template) => <option key={template.id} value={template.id}>{template.displayName} · {template.templateKey} v{template.version}</option>)}</select></label><button className="button" disabled={busyKey === `variant:${row.variantId}`} type="submit">Save override</button></form></li>; })}</ul> : <p className="admin-empty">No variants are available.</p>}</section></div>;
}
