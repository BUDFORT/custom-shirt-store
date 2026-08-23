import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS, hasAdminPermission, requireAdminPermission } from "@/lib/admin/auth/permissions";
import { listCategories } from "@/lib/admin/catalog/categories";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

export const dynamic = "force-dynamic";

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_READ);
  const source = await searchParams;
  const q = typeof source.q === "string" ? source.q : undefined;
  const status = source.status === "ACTIVE" || source.status === "ARCHIVED" ? source.status : undefined;
  const page = Math.max(1, Number(typeof source.page === "string" ? source.page : "1") || 1);
  const result = await listCategories(prisma, { q, status, page, pageSize: 25 });
  const canCreate = hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_CREATE);
  return (
    <div className="shell page-wrap">
      <AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/catalog", label: "Catalog" }, { label: "Categories" }]} />
      <AdminPageHeader eyebrow="Catalog" title="Categories" description="Operator-managed catalog categories." actions={canCreate ? <Link className="button" href="/admin/catalog/categories/new">Create Category</Link> : null} />
      <form className="admin-filters" action="/admin/catalog/categories" method="get">
        <label>Search<input name="q" defaultValue={q} placeholder="Name or slug" /></label>
        <label>Status<select name="status" defaultValue={status ?? ""}><option value="">All</option><option value="ACTIVE">ACTIVE</option><option value="ARCHIVED">ARCHIVED</option></select></label>
        <button className="button" type="submit">Apply filters</button>
      </form>
      {result.items.length ? (
        <div className="admin-table-wrap">
          <table className="admin-orders-table">
            <thead>
              <tr><th>Name</th><th>Slug</th><th>Status</th><th>Products</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {result.items.map((category) => (
                <tr key={category.id}>
                  <td>{category.name}</td>
                  <td>{category.slug}</td>
                  <td>{category.status}</td>
                  <td>{category.productCount}</td>
                  <td><Link href={`/admin/catalog/categories/${category.id}`}>Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="admin-empty-state">
          <p className="admin-empty">No categories yet.</p>
          {canCreate ? <Link className="button" href="/admin/catalog/categories/new">Create Category</Link> : null}
        </div>
      )}
    </div>
  );
}
