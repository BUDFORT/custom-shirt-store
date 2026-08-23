import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS, hasAdminPermission, requireAdminPermission } from "@/lib/admin/auth/permissions";
import { getCategory } from "@/lib/admin/catalog/categories";
import { prisma } from "@/lib/prisma";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminCategoryForm } from "@/components/admin/AdminCategoryForm";

export const dynamic = "force-dynamic";

export default async function EditCategoryPage({ params }: { params: Promise<{ categoryId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_UPDATE);
  const { categoryId } = await params;
  const category = await getCategory(prisma, categoryId);
  if (!category) notFound();
  return (
    <div className="shell page-wrap">
      <AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/catalog", label: "Catalog" }, { href: "/admin/catalog/categories", label: "Categories" }, { href: `/admin/catalog/categories/${category.id}`, label: category.name }, { label: "Edit" }]} />
      <AdminPageHeader eyebrow="Catalog" title={`Edit ${category.name}`} description="Update category basics and save a new version." actions={<><Link className="button button-light" href={`/admin/catalog/categories/${category.id}`}>Return to Category</Link>{hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_READ) ? <Link className="button button-light" href="/admin/catalog/categories">Categories</Link> : null}</>} />
      <AdminCategoryForm csrfToken={principal.csrfToken} mode="edit" categoryId={category.id} initialName={category.name} initialSlug={category.slug} expectedVersion={category.version} />
    </div>
  );
}
