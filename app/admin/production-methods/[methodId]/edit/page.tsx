import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { canEditProductionMethodCode, getProductionMethodAdmin } from "@/lib/production-methods/admin";
import { AdminProductionMethodForm } from "@/components/admin/AdminProductionMethodForm";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
export const dynamic = "force-dynamic";
export default async function EditProductionMethodPage({ params }: { params: Promise<{ methodId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.PRODUCTION_METHODS_UPDATE);
  const { methodId } = await params;
  const method = await getProductionMethodAdmin(methodId);
  if (!method) notFound();
  const codeLocked = !(await canEditProductionMethodCode(methodId));
  return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/production-methods", label: "Production Methods" }, { href: `/admin/production-methods/${method.id}`, label: method.name }, { label: "Edit" }]} /><AdminPageHeader eyebrow="Production" title={`Edit ${method.name}`} description={method.code} actions={<Link className="button button-light" href={`/admin/production-methods/${method.id}`}>Return to Method</Link>} /><AdminProductionMethodForm csrfToken={principal.csrfToken} mode="edit" method={{ id: method.id, code: method.code, name: method.name, description: method.description, version: method.version, codeLocked }} /></div>;
}
