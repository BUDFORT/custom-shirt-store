import type { Metadata } from "next";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminOrderFilters } from "@/components/admin/AdminOrderFilters";
import { AdminOrderList } from "@/components/admin/AdminOrderList";
import { AdminPagination } from "@/components/admin/AdminPagination";
import { AdminPaymentReviews } from "@/components/admin/AdminPaymentReviews";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminOrdersRepository } from "@/lib/admin/orders/repository";
import { parseAdminOrderQuery } from "@/lib/admin/orders/search";

export const metadata:Metadata={title:"Orders"};export const dynamic="force-dynamic";export const revalidate=0;
type Search=Promise<Record<string,string|string[]|undefined>>;
export default async function AdminOrdersPage({searchParams}:{searchParams:Search}){const principal=await requireAdmin();requireAdminPermission(principal,ADMIN_PERMISSIONS.ORDERS_READ);const source=await searchParams,params=new URLSearchParams();for(const[key,value]of Object.entries(source))if(typeof value==="string")params.set(key,value);let result;let filterError="";try{result=await adminOrdersRepository.list(parseAdminOrderQuery(params));}catch(problem){filterError=problem instanceof Error&&"status" in problem&&problem.status===400?problem.message:"Orders are temporarily unavailable.";result={items:[],nextCursor:null,pageSize:25};}const values=Object.fromEntries(params.entries());return <div className="shell page-wrap admin-orders-page"><AdminBreadcrumbs crumbs={[{href:"/admin",label:"Admin"},{label:"Orders"}]} /><AdminPageHeader eyebrow="Internal operations" title="Orders" description="Payment state is read-only. Fulfillment changes are recorded separately." actions={<AdminLogoutButton csrfToken={principal.csrfToken}/>} /><AdminPaymentReviews/>{filterError&&<p className="admin-alert" role="alert">{filterError}</p>}<AdminOrderFilters values={values}/><AdminOrderList orders={result.items}/><AdminPagination nextCursor={result.nextCursor} params={params}/></div>;}
