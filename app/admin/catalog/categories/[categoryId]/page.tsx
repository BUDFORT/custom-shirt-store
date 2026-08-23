import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS, hasAdminPermission, requireAdminPermission } from "@/lib/admin/auth/permissions";
import { getCategory } from "@/lib/admin/catalog/categories";
import { prisma } from "@/lib/prisma";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminCategoryLifecycleActions } from "@/components/admin/AdminCategoryLifecycleActions";

export const dynamic = "force-dynamic";

export default async function CategoryDetailPage({ params }: { params: Promise<{ categoryId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_READ);
  const { categoryId } = await params;
  const category = await getCategory(prisma, categoryId);
  if (!category) notFound();
  const canEdit = hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_UPDATE);
  const canArchive = category.status === "ACTIVE" && hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_ARCHIVE);
  const canRestore = category.status === "ARCHIVED" && hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_RESTORE);
  return (
    <div className="shell page-wrap">
      <AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/catalog", label: "Catalog" }, { href: "/admin/catalog/categories", label: "Categories" }, { label: category.name }]} />
      <AdminPageHeader eyebrow="Catalog" title={category.name} description={`${category.slug} · ${category.status} · v${category.version}`} actions={canEdit ? <Link className="button" href={`/admin/catalog/categories/${category.id}/edit`}>Edit Category</Link> : null} />
      <section className="admin-detail-section">
        <h2>Summary</h2>
        <div className="admin-summary-grid">
          <div><span>Name</span><strong>{category.name}</strong></div>
          <div><span>Slug</span><strong>{category.slug}</strong></div>
          <div><span>Status</span><strong>{category.status}</strong></div>
          <div><span>Version</span><strong>{category.version}</strong></div>
          <div><span>Products</span><strong>{category.productCount}</strong></div>
        </div>
        <p>Created {new Date(category.createdAt).toLocaleString()} · Updated {new Date(category.updatedAt).toLocaleString()}</p>
        <div className="admin-inline-actions">
          {canEdit ? <Link className="button button-light" href={`/admin/catalog/categories/${category.id}/edit`}>Edit</Link> : null}
          {canArchive ? <AdminCategoryLifecycleActions csrfToken={principal.csrfToken} categoryId={category.id} expectedVersion={category.version} action="archive" /> : null}
          {canRestore ? <AdminCategoryLifecycleActions csrfToken={principal.csrfToken} categoryId={category.id} expectedVersion={category.version} action="restore" /> : null}
        </div>
      </section>
      <section className="admin-detail-section">
        <h2>Products</h2>
        {category.products.length ? (
          <ul>
            {category.products.map((product) => <li key={product.id}><Link href={`/admin/catalog/${product.id}`}>{product.name}</Link> · {product.status} · v{product.version}</li>)}
          </ul>
        ) : (
          <p>No products assigned.</p>
        )}
      </section>
    </div>
  );
}
