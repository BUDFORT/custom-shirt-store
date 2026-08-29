"use client";
import { useState } from "react";
import { useCart } from "@/components/CartProvider";
import type { CustomerReorderDto } from "@/lib/customer/orders/reorder-types";

export function OrderReorderAction({ orderId }: Readonly<{ orderId: string }>) {
  const { addItem } = useCart();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function reorder() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/account/orders/${encodeURIComponent(orderId)}/reorder`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!response.ok) throw new Error(response.status === 401 ? "Sign in required." : "This order could not be reordered.");
      const prepared = await response.json() as CustomerReorderDto;
      const added: string[] = [];
      const unavailable: string[] = [];
      const priceChanged: string[] = [];
      for (const item of prepared.items) {
        const result = await addItem({ product: {}, variantId: item.variantId, ...(item.designId ? { designId: item.designId } : {}), color: item.historicalColor, size: item.historicalSize, requestedQuantity: item.quantity });
        if (!result.ok) unavailable.push(`${item.historicalName} (${result.message})`);
        else {
          added.push(item.historicalName);
          if (result.currentUnitPriceCents !== item.historicalUnitPriceCents) priceChanged.push(item.historicalName);
        }
      }
      const parts = [`Added ${added.length} ${added.length === 1 ? "item" : "items"}.`];
      if (unavailable.length) parts.push(`Unavailable: ${unavailable.join(", ")}.`);
      if (priceChanged.length) parts.push(`Price updated: ${priceChanged.join(", " )}.`);
      setMessage(parts.join(" "));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "This order could not be reordered.");
    } finally {
      setBusy(false);
    }
  }

  return <div><button className="button button-light" type="button" onClick={() => void reorder()} disabled={busy}>{busy ? "Checking availability…" : "Reorder"}</button>{message && <p role="status">{message}</p>}</div>;
}
