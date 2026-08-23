import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { prisma } from "@/lib/prisma";
import { createCategory, listCategories } from "@/lib/admin/catalog/categories";

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_READ);
    void principal;
    const searchParams = request.nextUrl.searchParams;
    const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.max(1, Math.min(100, Number(searchParams.get("pageSize") ?? "25") || 25));
    const status = searchParams.get("status");
    const q = searchParams.get("q") ?? undefined;
    const result = await listCategories(prisma, { q, status: status === "ACTIVE" || status === "ARCHIVED" ? status : undefined, page, pageSize });
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_CREATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AdminAuthError("INVALID_REQUEST", "JSON content is required.", 400);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    if (typeof body.name !== "string" || typeof body.slug !== "string" || Object.keys(body).some((key) => !["csrfToken", "name", "slug"].includes(key))) {
      throw new AdminAuthError("INVALID_REQUEST", "Category request is invalid.", 400);
    }
    const category = await createCategory(prisma, principal, { name: body.name, slug: body.slug });
    return NextResponse.json({ category }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
