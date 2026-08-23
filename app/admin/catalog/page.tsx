/* eslint-disable react-hooks/error-boundaries -- server data errors are sanitized before rendering. */
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS, hasAdminPermission } from "@/lib/admin/auth/permissions";
import { adminCatalogRepository } from "@/lib/admin/catalog/repository";
import { parseAdminCatalogQuery } from "@/lib/admin/catalog/search";
import { AdminCatalogFilters } from "@/components/admin/AdminCatalogFilters";
import { AdminCatalogList } from "@/components/admin/AdminCatalogList";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

export const dynamic = "force-dynamic";

export default async function CatalogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_READ);
  const source = await searchParams;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(source)) if (typeof v === "string") params.set(k, v);
  let query;
  try {
    query = parseAdminCatalogQuery(params);
  } catch (error) {
    return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { label: "Catalog" }]} /><p className="admin-alert" role="alert">{error instanceof Error ? error.message : "Catalog filters are invalid."}</p><Link className="button" href="/admin/catalog">Clear filters</Link></div>;
  }
  try {
    const result = await adminCatalogRepository.list(query);
    return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { label: "Catalog" }]} /><AdminPageHeader eyebrow="Internal operations" title="Catalog" description="Read-only product and variant information." actions={<><Link className="button button-light" href="/admin">Dashboard</Link>{hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_READ) ? <Link className="button button-light" href="/admin/catalog/categories">Categories</Link> : null}{hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_CREATE) ? <Link className="button" href="/admin/catalog/new">Create Product</Link> : null}</>} /><AdminCatalogFilters values={Object.fromEntries(params.entries())} /><AdminCatalogList {...result} /></div>;
  } catch {
    return <div className="shell page-wrap"><p className="admin-alert" role="alert">Catalog information is temporarily unavailable.</p></div>;
  }
}
