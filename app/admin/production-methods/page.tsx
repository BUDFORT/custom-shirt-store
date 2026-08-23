import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS, hasAdminPermission } from "@/lib/admin/auth/permissions";
import { listProductionMethodsAdmin } from "@/lib/production-methods/admin";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

export const dynamic = "force-dynamic";

export default async function ProductionMethodsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.PRODUCTION_METHODS_READ);
  const source = await searchParams;
  const q = typeof source.q === "string" ? source.q : "";
  const page = Math.max(1, Number(typeof source.page === "string" ? source.page : 1) || 1);
  const result = await listProductionMethodsAdmin(page, 25, q || undefined);
  return (
    <div className="shell page-wrap">
      <AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { label: "Production Methods" }]} />
      <AdminPageHeader eyebrow="Production" title="Production Methods" description="How products are produced." actions={<>{hasAdminPermission(principal, ADMIN_PERMISSIONS.PRODUCTION_METHODS_CREATE) ? <Link className="button" href="/admin/production-methods/new">Create Method</Link> : null}<Link className="button button-light" href="/admin">Dashboard</Link></>} />
      <form className="admin-detail-section" method="get"><label>Search<input name="q" defaultValue={q} /></label><button className="button" type="submit">Search</button></form>
      <section className="admin-detail-section"><h2>Methods</h2><div className="admin-table-wrap"><table className="admin-orders-table"><thead><tr><th>Name</th><th>Code</th><th>Status</th><th>Products</th><th>Version</th></tr></thead><tbody>{result.items.map((method) => <tr key={method.id}><td><Link href={`/admin/production-methods/${method.id}`}>{method.name}</Link></td><td>{method.code}</td><td>{method.active ? "ACTIVE" : "ARCHIVED"}</td><td>{method.productCount}</td><td>{method.version}</td></tr>)}</tbody></table></div></section>
    </div>
  );
}
