import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminCookieName } from "./config.ts";
import { AdminAuthError } from "./errors.ts";
import { resolveAdminSession } from "./session.ts";
import { requireAdminPermission, type AdminPermission } from "./permissions.ts";

export async function getAdminPrincipal(){const token=(await cookies()).get(adminCookieName())?.value;return resolveAdminSession(token);}
export async function requireAdmin(){let principal;try{principal=await getAdminPrincipal();}catch{redirect("/admin/login");}if(!principal)redirect("/admin/login");return principal;}
export async function requireAdminApi(token:string|undefined){const principal=await resolveAdminSession(token);if(!principal)throw new AdminAuthError("UNAUTHENTICATED","Admin authentication is required.",401);if(principal.role!=="ADMIN")throw new AdminAuthError("FORBIDDEN","Admin authorization is required.",403);return principal;}
export async function requireAdminApiPermission(token:string|undefined,permission:AdminPermission){const principal=await requireAdminApi(token);requireAdminPermission(principal,permission);return principal;}
