import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { prisma } from "@/lib/prisma";
import { updateProductBasics } from "@/lib/admin/catalog/commands";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_UPDATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AdminAuthError("INVALID_REQUEST", "JSON content is required.", 400);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const allowed = new Set(["csrfToken", "expectedVersion", "name", "handle", "categoryId", "productFamily", "description", "customizationEligible", "shippingClass", "taxClass"]);
    if (Object.keys(body).some((key) => !allowed.has(key))) throw new AdminAuthError("INVALID_REQUEST", "Product request is invalid.", 400);
    if (typeof body.expectedVersion !== "number" || typeof body.name !== "string" || typeof body.handle !== "string" || typeof body.categoryId !== "string" || typeof body.productFamily !== "string") {
      throw new AdminAuthError("INVALID_REQUEST", "Product request is invalid.", 400);
    }
    const { productId } = await params;
    const product = await updateProductBasics(prisma, principal, {
      productId,
      expectedVersion: body.expectedVersion,
      name: body.name,
      handle: body.handle,
      categoryId: body.categoryId,
      productFamily: body.productFamily as never,
      description: typeof body.description === "string" ? body.description : undefined,
      customizationEligible: typeof body.customizationEligible === "boolean" ? body.customizationEligible : undefined,
      shippingClass: typeof body.shippingClass === "string" ? body.shippingClass as never : undefined,
      taxClass: typeof body.taxClass === "string" ? body.taxClass as never : undefined,
    });
    return NextResponse.json({ product }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError && error.code === "DUPLICATE_HANDLE") {
      return NextResponse.json({ error: { code: error.code, message: error.message, fieldErrors: { handle: error.message } } }, { status: error.status, headers: { "Cache-Control": "private, no-store" } });
    }
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
