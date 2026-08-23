import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminCatalogRepository } from "@/lib/admin/catalog/repository";
import { AdminProductImageManager } from "@/components/admin/AdminProductImageManager";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminWorkspaceNav } from "@/components/admin/AdminWorkspaceNav";

export const dynamic = "force-dynamic";

export default async function ProductImagesPage({ params }: { params: Promise<{ productId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_IMAGES_UPDATE);
  const { productId } = await params;
  const product = await adminCatalogRepository.detail(productId).catch(() => null);
  if (!product) notFound();
  return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/catalog", label: "Catalog" }, { href: `/admin/catalog/${product.id}`, label: product.name }, { label: "Images" }]} /><AdminPageHeader eyebrow="Catalog" title={`${product.name} images`} description={product.slug} actions={<Link className="button button-light" href={`/admin/catalog/${product.id}`}>Return to Product</Link>} /><AdminWorkspaceNav productId={product.id}/><AdminProductImageManager csrfToken={principal.csrfToken} productId={product.id} images={product.images}/></div>;
}
