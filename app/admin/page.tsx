import { redirect } from "next/navigation";import { requireAdmin } from "@/lib/admin/auth/authorize";
export const dynamic="force-dynamic";export default async function AdminPage(){await requireAdmin();redirect("/admin/orders")}
