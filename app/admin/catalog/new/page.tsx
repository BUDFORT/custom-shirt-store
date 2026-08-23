import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS, hasAdminPermission } from "@/lib/admin/auth/permissions";
import { AdminCatalogCreateForm } from "@/components/admin/AdminCatalogCreateForm";
import { listActiveCategories } from "@/lib/admin/catalog/categories";

export const dynamic = "force-dynamic";

function makeHandle(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
}

export default async function NewCatalogProductPage() {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CREATE);
  const categories = await listActiveCategories(prisma);
  if (!categories.length) {
    return <div className="shell page-wrap"><Link href="/admin/catalog">← Catalog</Link><h1>Create product</h1><p className="admin-alert" role="alert">No active categories exist yet.</p>{hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_CREATE) ? <Link className="button" href="/admin/catalog/categories/new">Create Category</Link> : null}</div>;
  }
  const defaultHandle = makeHandle("New Product");
  return <div className="shell page-wrap"><header className="admin-page-header"><div><p className="eyebrow">Catalog</p><h1>Create product</h1><p>This creates a new draft product only.</p></div><div className="admin-actions"><Link className="button button-light" href="/admin/catalog">Back to Catalog</Link></div></header><AdminCatalogCreateForm csrfToken={principal.csrfToken} categories={categories} defaultHandle={defaultHandle} /></div>;
}
