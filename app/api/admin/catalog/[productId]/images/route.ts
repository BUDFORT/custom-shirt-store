import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { addProductImage, listProductImages } from "@/lib/catalog-images/service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  const token = request.cookies.get(adminCookieName())?.value;
  await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_READ);
  const { productId } = await params;
  const images = await listProductImages(productId);
  return NextResponse.json({ images }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_IMAGES_UPDATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    const form = await request.formData();
    if (!verifyCsrfToken(String(form.get("csrfToken") ?? ""), token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const file = form.get("file");
    if (!(file instanceof File)) throw new AdminAuthError("INVALID_REQUEST", "An image file is required.", 400);
    const { productId } = await params;
    const altTextValue = form.get("altText");
    const image = await addProductImage({ productId, role: String(form.get("role") ?? "GALLERY") as never, altText: typeof altTextValue === "string" ? altTextValue : undefined, file }, principal);
    return NextResponse.json({ image }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
