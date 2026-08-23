"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function AdminInventoryInitializeForm({ variantId, csrfToken }: Readonly<{ variantId: string; csrfToken: string }>) {
  const router = useRouter();
  const [initialQuantity, setInitialQuantity] = useState("0");
  const [lowStockThreshold, setLowStockThreshold] = useState("3");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/inventory/${variantId}/initialize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csrfToken,
          initialQuantity: Number(initialQuantity),
          lowStockThreshold: Number(lowStockThreshold),
          reason,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "The inventory could not be initialized.");
      router.refresh();
    } catch (problem) {
      setPending(false);
      setError(problem instanceof Error ? problem.message : "The inventory could not be initialized.");
    }
  }

  return (
    <form className="admin-detail-section" onSubmit={submit}>
      <h2>Initialize Inventory</h2>
      <label>
        Initial quantity
        <input inputMode="numeric" required value={initialQuantity} onChange={(event) => setInitialQuantity(event.target.value)} />
      </label>
      <label>
        Low-stock threshold
        <input inputMode="numeric" required value={lowStockThreshold} onChange={(event) => setLowStockThreshold(event.target.value)} />
      </label>
      <label>
        Reason
        <input value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} />
      </label>
      <input type="hidden" name="csrfToken" value={csrfToken} />
      <div className="admin-actions">
        <button className="button" type="submit" disabled={pending}>{pending ? "Initializing…" : "Initialize Inventory"}</button>
      </div>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  );
}
