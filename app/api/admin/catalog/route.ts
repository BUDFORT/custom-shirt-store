import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { prisma } from "@/lib/prisma";
import { createDraftProduct } from "@/lib/admin/catalog/commands";

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_CREATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AdminAuthError("INVALID_REQUEST", "JSON content is required.", 400);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const allowed = new Set(["csrfToken", "name", "handle", "categoryId", "productFamily", "description", "customizationEligible", "shippingClass", "taxClass"]);
    if (Object.keys(body).some((key) => !allowed.has(key))) throw new AdminAuthError("INVALID_REQUEST", "Product request is invalid.", 400);
    if (typeof body.name !== "string" || typeof body.handle !== "string" || typeof body.categoryId !== "string" || typeof body.productFamily !== "string") {
      throw new AdminAuthError("INVALID_REQUEST", "Product request is invalid.", 400);
    }
    const product = await createDraftProduct(prisma, principal, {
      name: body.name,
      handle: body.handle,
      categoryId: body.categoryId,
      productFamily: body.productFamily as never,
      description: typeof body.description === "string" ? body.description : undefined,
      customizationEligible: typeof body.customizationEligible === "boolean" ? body.customizationEligible : undefined,
      shippingClass: typeof body.shippingClass === "string" ? body.shippingClass as never : undefined,
      taxClass: typeof body.taxClass === "string" ? body.taxClass as never : undefined,
    });
    return NextResponse.json({ product }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
