import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS, hasAdminPermission, requireAdminPermission } from "@/lib/admin/auth/permissions";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminCategoryForm } from "@/components/admin/AdminCategoryForm";

export const dynamic = "force-dynamic";

export default async function NewCategoryPage() {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_CREATE);
  const canList = hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_READ);
  return (
    <div className="shell page-wrap">
      <AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/catalog", label: "Catalog" }, { href: "/admin/catalog/categories", label: "Categories" }, { label: "Create Category" }]} />
      <AdminPageHeader eyebrow="Catalog" title="Create Category" description="Create a new operator-managed category." actions={canList ? <Link className="button button-light" href="/admin/catalog/categories">Categories</Link> : null} />
      <AdminCategoryForm csrfToken={principal.csrfToken} mode="create" />
    </div>
  );
}
