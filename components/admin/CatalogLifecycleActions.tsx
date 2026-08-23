"use client";

import { useState } from "react";

type Action = "activate" | "archive" | "restore";

const labels: Record<Action, string> = {
  activate: "Activate Product",
  archive: "Archive Product",
  restore: "Restore to Draft",
};

const confirmations: Partial<Record<Action, string>> = {
  archive: "Archive this product? It will be removed from new storefront commerce, but history will be preserved.",
};

export function CatalogLifecycleActions({ productId, expectedVersion, csrfToken, action }: Readonly<{ productId: string; expectedVersion: number; csrfToken: string; action: Action }>) {
  const [pending, setPending] = useState(false);
  async function submit() {
    if (pending) return;
    const confirmation = confirmations[action];
    if (confirmation && !window.confirm(confirmation)) return;
    setPending(true);
    try {
      const response = await fetch(`/api/admin/catalog/${productId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csrfToken, expectedVersion, action }),
        cache: "no-store",
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "The product lifecycle update could not be completed.");
      window.location.reload();
    } catch (error) {
      setPending(false);
      window.alert(error instanceof Error ? error.message : "The product lifecycle update could not be completed.");
    }
  }
  return <button className="button" type="button" disabled={pending} onClick={() => void submit()}>{pending ? "Updating…" : labels[action]}</button>;
}
