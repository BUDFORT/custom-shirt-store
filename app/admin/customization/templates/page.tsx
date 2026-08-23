/* eslint-disable react-hooks/error-boundaries -- repository failures are sanitized before rendering. */
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS, hasAdminPermission } from "@/lib/admin/auth/permissions";
import { adminCustomizationTemplateRepository } from "@/lib/admin/customization/templates/repository";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CUSTOMIZATION_READ);
  try {
    const rows = await adminCustomizationTemplateRepository.list();
    return <div className="shell page-wrap"><AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/customization/templates", label: "Customization" }, { label: "Templates" }]} /><AdminPageHeader eyebrow="Customization" title="Templates" description="Immutable template versions and assignment visibility." actions={<>{hasAdminPermission(principal, ADMIN_PERMISSIONS.CUSTOMIZATION_CREATE) ? <Link className="button" href="/admin/customization/templates/new">Create Template</Link> : null}<Link className="button button-light" href="/admin">Dashboard</Link></>} />{rows.length ? <div className="admin-table-wrap"><table className="admin-orders-table"><thead><tr><th>Template</th><th>Family</th><th>Dimensions</th><th>Areas</th><th>Product assignments</th><th>Variant overrides</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><Link href={`/admin/customization/templates/${row.id}`}>{row.displayName}</Link><span>{row.templateKey} v{row.version}</span></td><td>{row.productFamily}</td><td>{row.physicalWidthMm} × {row.physicalHeightMm} mm</td><td>{row.printAreaCount}</td><td>{row.productCount}</td><td>{row.variantOverrideCount}</td></tr>)}</tbody></table></div> : <p className="admin-empty">No customization templates are available.</p>}</div>;
  } catch {
    return <div className="shell page-wrap"><p className="admin-alert" role="alert">Customization templates are temporarily unavailable.</p></div>;
  }
}
