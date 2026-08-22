import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminCatalogRepository } from "@/lib/admin/catalog/repository";
import { AdminCatalogEditForm } from "@/components/admin/AdminCatalogEditForm";
import { AdminWorkspaceNav } from "@/components/admin/AdminWorkspaceNav";

export const dynamic = "force-dynamic";

export default async function CatalogEditPage({ params }: { params: Promise<{ productId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_UPDATE);
  const { productId } = await params;
  const [product, categories] = await Promise.all([
    adminCatalogRepository.detail(productId).catch(() => null),
    prisma.category.findMany({ select: { id: true, name: true, slug: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 100 }),
  ]);
  if (!product) notFound();
  return (
    <div className="shell page-wrap">
      <p>
        <Link href={`/admin/catalog/${product.id}`}>Catalog</Link> / Edit {product.name}
      </p>
      <header className="admin-page-header">
        <div>
          <p className="eyebrow">Catalog</p>
          <h1>Edit product</h1>
          <p>Update basic catalog fields and save a new product version.</p>
        </div>
        <div className="admin-actions">
          <Link className="button button-light" href={`/admin/catalog/${product.id}`}>Back to Product</Link>
        </div>
      </header>
      <AdminWorkspaceNav productId={product.id}/>
      <AdminCatalogEditForm
        product={product}
        categories={categories}
        csrfToken={principal.csrfToken}
        canEditHandle={product.status === "DRAFT"}
      />
    </div>
  );
}
