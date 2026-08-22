import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { AdminCustomizationTemplateForm } from "@/components/admin/AdminCustomizationTemplateForm";

export const dynamic = "force-dynamic";

export default async function NewCustomizationTemplatePage() {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CUSTOMIZATION_CREATE);
  return <div className="shell page-wrap"><header className="admin-page-header"><div><p className="eyebrow">Customization</p><h1>Create template</h1><p>Creates version 1 of a real immutable customization template.</p></div><div className="admin-actions"><Link className="button button-light" href="/admin/customization/templates">Back to Templates</Link></div></header><AdminCustomizationTemplateForm csrfToken={principal.csrfToken} /></div>;
}
