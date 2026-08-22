import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { AdminCatalogCreateForm } from "@/components/admin/AdminCatalogCreateForm";

export const dynamic = "force-dynamic";

function makeHandle(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
}

export default async function NewCatalogProductPage() {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CREATE);
  const categories = await prisma.category.findMany({ select: { id: true, name: true, slug: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 100 });
  if (!categories.length) {
    return <div className="shell page-wrap"><Link href="/admin/catalog">← Catalog</Link><h1>Create product</h1><p className="admin-alert" role="alert">A product cannot be created yet because no categories exist.</p></div>;
  }
  const defaultHandle = makeHandle("New Product");
  return <div className="shell page-wrap"><header className="admin-page-header"><div><p className="eyebrow">Catalog</p><h1>Create product</h1><p>This creates a new draft product only.</p></div><div className="admin-actions"><Link className="button button-light" href="/admin/catalog">Back to Catalog</Link></div></header><AdminCatalogCreateForm csrfToken={principal.csrfToken} categories={categories} defaultHandle={defaultHandle} /></div>;
}
