import type { Metadata } from "next";import { redirect } from "next/navigation";import { AdminLoginForm } from "@/components/admin/AdminLoginForm";import { getAdminPrincipal } from "@/lib/admin/auth/authorize";
export const metadata:Metadata={title:"Admin sign in"};export const dynamic="force-dynamic";
export default async function AdminLoginPage(){try{if(await getAdminPrincipal())redirect("/admin/orders");}catch{}return <div className="shell page-wrap admin-login-page"><p className="eyebrow">Internal operations</p><AdminLoginForm/></div>}
