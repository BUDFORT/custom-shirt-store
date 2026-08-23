import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { AdminProductionMethodForm } from "@/components/admin/AdminProductionMethodForm";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
export const dynamic = "force-dynamic";
export default async function NewProductionMethodPage() { const principal = await requireAdmin(); requireAdminPermission(principal, ADMIN_PERMISSIONS.PRODUCTION_METHODS_CREATE); return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/production-methods", label: "Production Methods" }, { label: "Create" }]} /><AdminPageHeader eyebrow="Production" title="Create Production Method" description="Add a new production method record." actions={<Link className="button button-light" href="/admin/production-methods">Return to Production Methods</Link>} /><AdminProductionMethodForm csrfToken={principal.csrfToken} mode="create" /></div>; }
