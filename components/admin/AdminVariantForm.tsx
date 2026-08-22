"use client";
import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Variant = { id: string; sku: string; color: string; size: string; priceCents: number; version: number; skuLocked: boolean };
type Props = { csrfToken: string; productId: string; variant?: Variant; mode: "create" | "edit" };

function normalizeSkuPreview(value: string) {
  return value.trim().toUpperCase();
}

export function AdminVariantForm({ csrfToken, productId, variant, mode }: Props) {
  const router = useRouter();
  const [sku, setSku] = useState(variant?.sku ?? "");
  const [color, setColor] = useState(variant?.color ?? "");
  const [size, setSize] = useState(variant?.size ?? "");
  const [priceCents, setPriceCents] = useState(String(variant?.priceCents ?? ""));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const skuPreview = useMemo(() => normalizeSkuPreview(sku), [sku]);
  const action = mode === "create" ? `/api/admin/catalog/${productId}/variants` : `/api/admin/catalog/${productId}/variants/${variant?.id}`;
  const submitLabel = mode === "create" ? "Save Variant" : "Save Variant";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    const body = {
      csrfToken,
      sku,
      color,
      size,
      priceCents: Number(priceCents),
      expectedVersion: variant?.version,
    };
    const response = await fetch(action, { method: mode === "create" ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json();
    if (response.ok) { router.push(`/admin/catalog/${productId}`); router.refresh(); return; }
    if (payload.error?.fieldErrors) setFieldErrors(payload.error.fieldErrors);
    setError(payload.error?.message ?? "The variant could not be saved.");
    setPending(false);
  }

  return (
    <form className="admin-detail-section" onSubmit={submit}>
      <h2>{mode === "create" ? "Add variant" : "Edit variant"}</h2>
      {variant?.skuLocked ? <p>SKU is locked because this variant has operational history.</p> : null}
      <input type="hidden" name="expectedVersion" value={variant?.version ?? ""} />
      <label>
        SKU
        {mode === "edit" && variant?.skuLocked ? <input name="sku" readOnly value={sku} /> : <input name="sku" required maxLength={80} value={sku} onChange={(event) => setSku(event.target.value)} />}
        <small>Preview: {skuPreview}</small>
      </label>
      <label>
        Color
        <input name="color" required maxLength={80} value={color} onChange={(event) => setColor(event.target.value)} />
      </label>
      <label>
        Size
        <input name="size" required maxLength={40} value={size} onChange={(event) => setSize(event.target.value)} />
      </label>
      <label>
        Price
        <input name="priceCents" required inputMode="numeric" value={priceCents} onChange={(event) => setPriceCents(event.target.value)} />
      </label>
      <div className="admin-actions">
        <button className="button" type="submit" disabled={pending}>{submitLabel}</button>
        <button className="button button-light" type="button" onClick={() => router.push(`/admin/catalog/${productId}`)}>Cancel</button>
      </div>
      {fieldErrors.sku && <p role="alert">{fieldErrors.sku}</p>}
      {error && !fieldErrors.sku && <p role="alert">{error}</p>}
    </form>
  );
}
