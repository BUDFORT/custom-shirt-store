import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminCatalogRepository } from "@/lib/admin/catalog/repository";
import { AdminProductImageManager } from "@/components/admin/AdminProductImageManager";
import { AdminWorkspaceNav } from "@/components/admin/AdminWorkspaceNav";

export const dynamic = "force-dynamic";

export default async function ProductImagesPage({ params }: { params: Promise<{ productId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_IMAGES_UPDATE);
  const { productId } = await params;
  const product = await adminCatalogRepository.detail(productId).catch(() => null);
  if (!product) notFound();
  return <div className="shell page-wrap"><p><Link href={`/admin/catalog/${product.id}`}>Catalog detail</Link> / Images</p><header className="admin-page-header"><div><p className="eyebrow">Product images</p><h1>{product.name}</h1><p>{product.slug}</p></div><div className="admin-actions"><Link className="button button-light" href={`/admin/catalog/${product.id}`}>Back to Product</Link></div></header><AdminWorkspaceNav productId={product.id}/><AdminProductImageManager csrfToken={principal.csrfToken} productId={product.id} images={product.images}/></div>;
}
