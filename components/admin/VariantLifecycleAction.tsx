"use client";

import { useState } from "react";

type Action = "activate" | "deactivate";

const labels: Record<Action, string> = {
  activate: "Activate Variant",
  deactivate: "Deactivate Variant",
};

export function VariantLifecycleAction({ productId, variantId, expectedVersion, csrfToken, action }: Readonly<{ productId: string; variantId: string; expectedVersion: number; csrfToken: string; action: Action }>) {
  const [pending, setPending] = useState(false);
  async function submit() {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch(`/api/admin/catalog/${productId}/variants/${variantId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csrfToken, expectedVersion, action }),
        cache: "no-store",
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "The variant lifecycle update could not be completed.");
      window.location.reload();
    } catch (error) {
      setPending(false);
      window.alert(error instanceof Error ? error.message : "The variant lifecycle update could not be completed.");
    }
  }
  return <button className="button button-light" type="button" disabled={pending} onClick={() => void submit()}>{pending ? "Updating…" : labels[action]}</button>;
}
