import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { AdminCustomizationTemplateForm } from "@/components/admin/AdminCustomizationTemplateForm";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

export const dynamic = "force-dynamic";

export default async function NewCustomizationTemplatePage() {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CUSTOMIZATION_CREATE);
  return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/customization/templates", label: "Customization" }, { href: "/admin/customization/templates", label: "Templates" }, { label: "Create" }]} /><AdminPageHeader eyebrow="Customization" title="Create Template" description="Creates version 1 of a real immutable customization template." actions={<Link className="button button-light" href="/admin/customization/templates">Return to Templates</Link>} /><AdminCustomizationTemplateForm csrfToken={principal.csrfToken} /></div>;
}
