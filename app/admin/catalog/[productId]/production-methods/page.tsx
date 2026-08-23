import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { getProductProductionMethodsAdmin } from "@/lib/production-methods/admin";
import { AdminProductionMethodAssignments } from "@/components/admin/AdminProductionMethodAssignments";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminWorkspaceNav } from "@/components/admin/AdminWorkspaceNav";
export const dynamic = "force-dynamic";
export default async function ProductProductionMethodsPage({ params }: { params: Promise<{ productId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.PRODUCTION_METHODS_ASSIGN);
  const { productId } = await params;
  const data = await getProductProductionMethodsAdmin(productId);
  if (!data) notFound();
  return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/catalog", label: "Catalog" }, { href: `/admin/catalog/${data.product.id}`, label: data.product.name }, { label: "Production Methods" }]} /><AdminPageHeader eyebrow="Catalog" title={`${data.product.name} production methods`} description="Assign production methods to this product." actions={<Link className="button button-light" href={`/admin/catalog/${data.product.id}`}>Return to Product</Link>} /><AdminWorkspaceNav productId={data.product.id}/><AdminProductionMethodAssignments csrfToken={principal.csrfToken} productId={data.product.id} assigned={data.assigned} available={data.available}/></div>;
}
