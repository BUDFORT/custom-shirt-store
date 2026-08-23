import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { prisma } from "@/lib/prisma";
import { archiveCategory, restoreCategory, updateCategory } from "@/lib/admin/catalog/categories";

export async function PATCH(request: NextRequest, { params }: { params: Promise<unknown> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AdminAuthError("INVALID_REQUEST", "JSON content is required.", 400);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const { categoryId } = (await params) as { categoryId: string };
    if (body.action === "archive") {
      const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_ARCHIVE);
      const expectedVersion = Number(body.expectedVersion);
      if (!Number.isInteger(expectedVersion)) throw new AdminAuthError("INVALID_REQUEST", "Category request is invalid.", 400);
      const category = await archiveCategory(prisma, principal, { categoryId, expectedVersion });
      return NextResponse.json({ category }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (body.action === "restore") {
      const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_RESTORE);
      const expectedVersion = Number(body.expectedVersion);
      if (!Number.isInteger(expectedVersion)) throw new AdminAuthError("INVALID_REQUEST", "Category request is invalid.", 400);
      const category = await restoreCategory(prisma, principal, { categoryId, expectedVersion });
      return NextResponse.json({ category }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_CATEGORIES_UPDATE);
    const expectedVersion = Number(body.expectedVersion);
    if (!Number.isInteger(expectedVersion) || typeof body.name !== "string" || typeof body.slug !== "string") {
      throw new AdminAuthError("INVALID_REQUEST", "Category request is invalid.", 400);
    }
    const category = await updateCategory(prisma, principal, { categoryId, expectedVersion, name: body.name, slug: body.slug });
    return NextResponse.json({ category }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError && error.code === "DUPLICATE_CATEGORY") {
      return NextResponse.json({ error: { code: error.code, message: "Category slug already exists" } }, { status: error.status, headers: { "Cache-Control": "private, no-store" } });
    }
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
