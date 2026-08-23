/* eslint-disable react-hooks/error-boundaries -- failures are sanitized before rendering. */
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminInventoryRepository } from "@/lib/admin/inventory/repository";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

export const dynamic = "force-dynamic";

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.INVENTORY_READ);
  const { q } = await searchParams;
  try {
    const rows = await adminInventoryRepository.list(q);
    return (
      <main className="shell page-wrap">
        <AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { label: "Inventory" }]} />
        <AdminPageHeader eyebrow="Internal operations" title="Inventory" description="Read-only balance and ledger reconciliation." actions={<Link className="button button-light" href="/admin">Dashboard</Link>} />
        <form className="admin-filters"><label>Search SKU or product<input name="q" defaultValue={q ?? ""} /></label><button className="button" type="submit">Search</button></form>
        {rows.length === 0 ? <p role="status">No inventory matches found.</p> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>SKU</th><th>Product</th><th>Variant</th><th>Quantity</th><th>Ledger</th></tr></thead><tbody>{rows.map(r => <tr key={r.variantId}><td><Link href={`/admin/inventory/${r.variantId}`}>{r.sku}</Link></td><td>{r.productName}</td><td>{r.color} / {r.size}</td><td>{r.quantity ?? "—"}</td><td>{r.latestBalanceAfter === null ? "NO_LEDGER" : r.latestBalanceAfter === r.quantity ? "MATCH" : "MISMATCH"}</td></tr>)}</tbody></table></div>}
      </main>
    );
  } catch {
    return <main className="shell page-wrap"><p className="admin-alert" role="alert">Inventory information is temporarily unavailable.</p></main>;
  }
}
