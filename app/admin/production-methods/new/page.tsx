import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { AdminProductionMethodForm } from "@/components/admin/AdminProductionMethodForm";
export const dynamic = "force-dynamic";
export default async function NewProductionMethodPage() { const principal = await requireAdmin(); requireAdminPermission(principal, ADMIN_PERMISSIONS.PRODUCTION_METHODS_CREATE); return <div className="shell page-wrap"><Link href="/admin/production-methods">← Production methods</Link><h1>Create production method</h1><AdminProductionMethodForm csrfToken={principal.csrfToken} mode="create" /></div>; }
