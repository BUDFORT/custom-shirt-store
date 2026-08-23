/* eslint-disable react-hooks/error-boundaries -- failures are sanitized before rendering. */
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { purchasingReceiptRepository } from "@/lib/admin/purchasing-receipts/repository";
import { AdminPurchaseReceiptForm } from "@/components/admin/AdminPurchaseReceiptForm";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
export const dynamic="force-dynamic";
export default async function ReceiptsPage(){const p=await requireAdmin();requireAdminPermission(p,ADMIN_PERMISSIONS.PURCHASING_READ);try{const rows=await purchasingReceiptRepository.list();return <main className="shell page-wrap"><AdminBreadcrumbs crumbs={[{href:"/admin",label:"Admin"},{href:"/admin/purchasing/receipts",label:"Purchasing"},{label:"Receipts"}]} /><AdminPageHeader eyebrow="Purchasing" title="Receipts" description="Received inventory and receipt records." actions={<Link className="button button-light" href="/admin">Dashboard</Link>} /><AdminPurchaseReceiptForm csrfToken={p.csrfToken}/>{rows.length===0?<p role="status">No purchase receipts found.</p>:<table className="admin-table"><tbody>{rows.map(r=><tr key={r.id}><td><Link href={`/admin/purchasing/receipts/${r.id}`}>{r.receiptNumber}</Link></td><td>{r.supplierName}</td><td>{r.receivedAt.toLocaleDateString()}</td><td>{r._count.lines}</td></tr>)}</tbody></table>}</main>}catch{return <main className="shell page-wrap"><p role="alert">Purchase receipts are temporarily unavailable.</p></main>}}
