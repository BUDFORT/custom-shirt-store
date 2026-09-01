import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminCatalogRepository } from "@/lib/admin/catalog/repository";
import { AdminVariantForm } from "@/components/admin/AdminVariantForm";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminWorkspaceNav } from "@/components/admin/AdminWorkspaceNav";

export const dynamic = "force-dynamic";

export default async function EditVariantPage({ params }: { params: Promise<{ productId: string; variantId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_VARIANTS_UPDATE);
  const { productId, variantId } = await params;
  const [product, variant] = await Promise.all([
    adminCatalogRepository.detail(productId).catch(() => null),
    prisma.productVariant.findUnique({ where: { id: variantId }, select: { id: true, productId: true, sku: true, color: true, size: true, priceCents: true, version: true, status: true } }).catch(() => null),
  ]);
  if (!product || !variant || variant.productId !== product.id) notFound();
  const [inventoryTransactions, purchaseReceiptLines, orderItems] = await Promise.all([
    prisma.inventoryTransaction.count({ where: { productVariantId: variant.id } }),
    prisma.purchaseReceiptLine.count({ where: { productVariantId: variant.id } }),
    prisma.orderItem.count({ where: { productVariantId: variant.id } }),
  ]);
  const skuLocked = inventoryTransactions > 0 || purchaseReceiptLines > 0 || orderItems > 0;
  return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/catalog", label: "Catalog" }, { href: `/admin/catalog/${product.id}`, label: product.name }, { label: "Edit Variant" }]} /><AdminPageHeader eyebrow="Catalog" title={`Edit ${variant.sku}`} description={`${product.name} · ${variant.status ?? "DRAFT"}`} actions={<Link className="button button-light" href={`/admin/catalog/${product.id}`}>Return to Product</Link>} /><AdminWorkspaceNav productId={product.id}/><section className="admin-detail-section"><h2>Lifecycle</h2><p>Status: <strong>{variant.status ?? "DRAFT"}</strong></p><p>Lifecycle control is managed from the product workspace.</p></section><AdminVariantForm csrfToken={principal.csrfToken} productId={product.id} mode="edit" variant={{ id: variant.id, sku: variant.sku, color: variant.color??"", size: variant.size??"", priceCents: variant.priceCents, version: variant.version, skuLocked }}/></div>;
}
