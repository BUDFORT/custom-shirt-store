/* eslint-disable react-hooks/error-boundaries -- errors are sanitized before rendering. */
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { listLowStock } from "@/lib/admin/inventory/low-stock";
import { AdminLowStockTable } from "@/components/admin/AdminLowStockTable";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
export const dynamic="force-dynamic";
export default async function LowStockPage({searchParams}:{searchParams:Promise<{q?:string;outOfStock?:string}>}){const principal=await requireAdmin();requireAdminPermission(principal,ADMIN_PERMISSIONS.INVENTORY_READ);const params=await searchParams;try{const items=await listLowStock({q:params.q,outOfStock:params.outOfStock==="1"});return <main className="shell page-wrap"><AdminBreadcrumbs crumbs={[{href:"/admin",label:"Admin"},{href:"/admin/inventory",label:"Inventory"},{label:"Low Stock"}]} /><AdminPageHeader eyebrow="Inventory" title="Low Stock" description="Read-only variants requiring replenishment attention." actions={<Link className="button button-light" href="/admin/inventory">Return to Inventory</Link>} /><form className="admin-filters"><label>Search SKU or product<input name="q" defaultValue={params.q??""}/></label><label><input name="outOfStock" value="1" type="checkbox" defaultChecked={params.outOfStock==="1"}/> Out of stock only</label><button className="button">Filter</button></form>{items.length===0?<p role="status">No low-stock variants found.</p>:<AdminLowStockTable items={items}/>}</main>}catch{return <main className="shell page-wrap"><p className="admin-alert" role="alert">Low-stock information is temporarily unavailable.</p></main>}}
