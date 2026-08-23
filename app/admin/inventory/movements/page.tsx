/* eslint-disable react-hooks/error-boundaries -- errors are sanitized before rendering. */
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { listInventoryMovements } from "@/lib/admin/inventory/movements-report";
import { AdminInventoryMovementsTable } from "@/components/admin/AdminInventoryMovementsTable";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
export const dynamic="force-dynamic";
export default async function InventoryMovementsPage({searchParams}:{searchParams:Promise<{q?:string;type?:string;sourceType?:string}>}){const principal=await requireAdmin();requireAdminPermission(principal,ADMIN_PERMISSIONS.INVENTORY_READ);const params=await searchParams;try{const result=await listInventoryMovements(params);return <main className="shell page-wrap"><AdminBreadcrumbs crumbs={[{href:"/admin",label:"Admin"},{href:"/admin/inventory",label:"Inventory"},{label:"Movements"}]} /><AdminPageHeader eyebrow="Inventory" title="Movements" description="Append-only inventory transaction history." actions={<Link className="button button-light" href="/admin/inventory">Return to Inventory</Link>} /><form className="admin-filters"><label>Search SKU, product, or reference<input name="q" defaultValue={params.q??""}/></label><label>Type<input name="type" defaultValue={params.type??""}/></label><label>Source type<input name="sourceType" defaultValue={params.sourceType??""}/></label><button className="button">Filter</button></form>{result.items.length===0?<p role="status">No inventory movements found.</p>:<AdminInventoryMovementsTable items={result.items}/>}</main>}catch{return <main className="shell page-wrap"><p className="admin-alert" role="alert">Inventory movement history is temporarily unavailable.</p></main>}}
