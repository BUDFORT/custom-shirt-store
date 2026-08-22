import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { moveProductImage, removeProductImage, updateProductImage } from "@/lib/catalog-images/service";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ productId: string; imageId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_IMAGES_UPDATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    const body = await request.json() as Record<string, unknown>;
    if (!verifyCsrfToken(String(body.csrfToken ?? ""), token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const { productId, imageId } = await params;
    if (body.direction === "up" || body.direction === "down") {
      const result = await moveProductImage({ productId, imageId, direction: body.direction }, principal);
      return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
    }
    const image = await updateProductImage({ productId, imageId, altText: typeof body.altText === "string" ? body.altText : undefined, role: typeof body.role === "string" ? body.role as never : undefined, position: typeof body.position === "number" ? body.position : undefined }, principal as never);
    return NextResponse.json({ image }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ productId: string; imageId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_IMAGES_UPDATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    const body = await request.json() as Record<string, unknown>;
    if (!verifyCsrfToken(String(body.csrfToken ?? ""), token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const { productId, imageId } = await params;
    await removeProductImage({ productId, imageId }, principal as never);
    return NextResponse.json({ removed: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
