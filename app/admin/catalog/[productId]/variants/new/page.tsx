import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminCatalogRepository } from "@/lib/admin/catalog/repository";
import { AdminVariantForm } from "@/components/admin/AdminVariantForm";
import { AdminWorkspaceNav } from "@/components/admin/AdminWorkspaceNav";
export const dynamic="force-dynamic";
export default async function NewVariantPage({params}:{params:Promise<{productId:string}>}){const principal=await requireAdmin();requireAdminPermission(principal,ADMIN_PERMISSIONS.CATALOG_VARIANTS_CREATE);const {productId}=await params;const product=await adminCatalogRepository.detail(productId).catch(()=>null);if(!product)notFound();return <div className="shell page-wrap"><Link href={`/admin/catalog/${product.id}`}>← Product</Link><h1>Add variant</h1><p>{product.name}</p><AdminWorkspaceNav productId={product.id}/><AdminVariantForm csrfToken={principal.csrfToken} productId={product.id} mode="create"/></div>}
