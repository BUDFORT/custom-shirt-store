/* eslint-disable react-hooks/error-boundaries -- failures are sanitized before rendering. */
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminInventoryRepository } from "@/lib/admin/inventory/repository";
import { AdminInventoryInitializeForm } from "@/components/admin/AdminInventoryInitializeForm";
import { AdminInventoryReceiveForm } from "@/components/admin/AdminInventoryReceiveForm";
import { AdminInventoryAdjustmentForm } from "@/components/admin/AdminInventoryAdjustmentForm";
import { AdminInventoryMovementForm } from "@/components/admin/AdminInventoryMovementForm";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

export const dynamic = "force-dynamic";
export default async function InventoryDetail({ params }: { params: Promise<{ variantId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.INVENTORY_READ);
  const { variantId } = await params;
  try {
    const item = await adminInventoryRepository.detail(variantId);
    if (!item) notFound();
    return <main className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/inventory", label: "Inventory" }, { label: item.sku }]} /><AdminPageHeader eyebrow="Inventory" title={item.sku} description={`${item.productName} · ${item.color} / ${item.size}`} actions={<Link className="button button-light" href="/admin/inventory">Return to Inventory</Link>} />{item.quantity === null ? <><p>Inventory not initialized.</p><AdminInventoryInitializeForm variantId={variantId} csrfToken={principal.csrfToken} /></> : <><p>Current quantity: {item.quantity ?? "—"} · Low-stock threshold: {item.lowStockThreshold ?? "—"}</p><p>Reconciliation: {item.reconciliation.status}</p><AdminInventoryReceiveForm variantId={variantId} csrfToken={principal.csrfToken}/><AdminInventoryAdjustmentForm variantId={variantId} csrfToken={principal.csrfToken}/><AdminInventoryMovementForm variantId={variantId} csrfToken={principal.csrfToken} type="RETURN"/><AdminInventoryMovementForm variantId={variantId} csrfToken={principal.csrfToken} type="DAMAGE"/><h2>Ledger history</h2>{item.history.items.length===0?<p>No ledger entries.</p>:<ul>{item.history.items.map(entry=><li key={entry.id}>{entry.type}: {entry.quantityDelta} → {entry.balanceAfter} ({new Date(entry.createdAt).toLocaleString()})</li>)}</ul>}</>}</main>;
  } catch {
    return <main className="shell page-wrap"><p className="admin-alert" role="alert">Inventory detail is temporarily unavailable.</p></main>;
  }
}
