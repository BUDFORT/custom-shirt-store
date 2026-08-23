import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminCatalogRepository } from "@/lib/admin/catalog/repository";
import { getCategoryForProductSelection } from "@/lib/admin/catalog/categories";
import { AdminCatalogEditForm } from "@/components/admin/AdminCatalogEditForm";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminWorkspaceNav } from "@/components/admin/AdminWorkspaceNav";

export const dynamic = "force-dynamic";

export default async function CatalogEditPage({ params }: { params: Promise<{ productId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_UPDATE);
  const { productId } = await params;
  const [product, categories] = await Promise.all([
    adminCatalogRepository.detail(productId).catch(() => null),
    adminCatalogRepository.detail(productId).then((detail) => getCategoryForProductSelection(prisma, detail?.categoryId)).catch(() => []),
  ]);
  if (!product) notFound();
  return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/catalog", label: "Catalog" }, { href: `/admin/catalog/${product.id}`, label: product.name }, { label: "Edit" }]} /><AdminPageHeader eyebrow="Catalog" title={`Edit ${product.name}`} description="Update basic catalog fields and save a new product version." actions={<Link className="button button-light" href={`/admin/catalog/${product.id}`}>Return to Product</Link>} /><AdminWorkspaceNav productId={product.id}/><AdminCatalogEditForm product={product} categories={categories} csrfToken={principal.csrfToken} canEditHandle={product.status === "DRAFT"}/></div>;
}
