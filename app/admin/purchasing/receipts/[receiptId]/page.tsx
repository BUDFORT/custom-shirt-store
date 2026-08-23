import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { purchasingReceiptRepository } from "@/lib/admin/purchasing-receipts/repository";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
export const dynamic="force-dynamic";export default async function ReceiptDetail({params}:{params:Promise<{receiptId:string}>}){const p=await requireAdmin();requireAdminPermission(p,ADMIN_PERMISSIONS.PURCHASING_READ);const {receiptId}=await params;const receipt=await purchasingReceiptRepository.detail(receiptId);if(!receipt)notFound();return <main className="shell page-wrap"><AdminBreadcrumbs crumbs={[{href:"/admin",label:"Admin"},{href:"/admin/purchasing/receipts",label:"Purchasing"},{label:receipt.receiptNumber}]} /><AdminPageHeader eyebrow="Purchasing" title={receipt.receiptNumber} description={`${receipt.supplierName} · ${receipt.receivedAt.toLocaleDateString()}`} actions={<Link className="button button-light" href="/admin/purchasing/receipts">Return to Receipts</Link>} /><table className="admin-table"><tbody>{receipt.lines.map(line=><tr key={line.id}><td>{line.productVariant.sku}</td><td>{line.productVariant.product.name}</td><td>{line.quantity}</td><td>{line.inventoryTransaction.balanceAfter}</td></tr>)}</tbody></table></main>}
