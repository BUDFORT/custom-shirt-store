import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { prisma } from "@/lib/prisma";
import { activateVariant, deactivateVariant, updateProductVariant } from "@/lib/admin/catalog/variant-commands";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ productId: string; variantId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const { productId, variantId } = await params;
    if (body.action === "activate") {
      const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_VARIANTS_ACTIVATE);
      const variant = await activateVariant(prisma as unknown as Parameters<typeof activateVariant>[0], principal, { productId, variantId, expectedVersion: Number(body.expectedVersion) });
      return NextResponse.json({ variant }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
    }
    if (body.action === "deactivate") {
      const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_VARIANTS_DEACTIVATE);
      const variant = await deactivateVariant(prisma as unknown as Parameters<typeof deactivateVariant>[0], principal, { productId, variantId, expectedVersion: Number(body.expectedVersion) });
      return NextResponse.json({ variant }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
    }
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_VARIANTS_UPDATE);
    const variant = await updateProductVariant(prisma as unknown as Parameters<typeof updateProductVariant>[0], principal, {
      productId,
      variantId,
      expectedVersion: Number(body.expectedVersion),
      sku: String(body.sku ?? ""),
      color: String(body.color ?? ""),
      size: String(body.size ?? ""),
      priceCents: Number(body.priceCents),
    });
    return NextResponse.json({ variant }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError && (error.code === "DUPLICATE_SKU" || error.code === "SKU_LOCKED")) {
      return NextResponse.json({ error: { code: error.code, message: error.message, fieldErrors: error.code === "DUPLICATE_SKU" ? { sku: error.message } : { sku: error.message } } }, { status: error.status, headers: { "Cache-Control": "private, no-store" } });
    }
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
