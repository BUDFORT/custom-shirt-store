import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { prisma } from "@/lib/prisma";
import { activateProduct, archiveProduct, restoreProductToDraft, updateProductBasics } from "@/lib/admin/catalog/commands";

async function readBody(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.startsWith("application/json")) {
    return await request.json() as Record<string, unknown>;
  }
  if (contentType.startsWith("application/x-www-form-urlencoded") || contentType.startsWith("multipart/form-data")) {
    const formData = await request.formData();
    return Object.fromEntries(formData.entries()) as Record<string, unknown>;
  }
  throw new AdminAuthError("INVALID_REQUEST", "JSON or form content is required.", 400);
}

async function handleWrite(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    const body = await readBody(request);
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const allowed = new Set(["csrfToken", "expectedVersion", "action", "name", "handle", "categoryId", "productFamily", "description", "customizationEligible", "shippingClass", "taxClass"]);
    if (Object.keys(body).some((key) => !allowed.has(key))) throw new AdminAuthError("INVALID_REQUEST", "Product request is invalid.", 400);
    const { productId } = await params;
    if (body.action === "activate") {
      const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_ACTIVATE);
      const expectedVersion = Number(body.expectedVersion);
      if (!Number.isInteger(expectedVersion)) throw new AdminAuthError("INVALID_REQUEST", "Product request is invalid.", 400);
      const product = await activateProduct(prisma, principal, { productId, expectedVersion });
      return NextResponse.json({ product }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
    }
    if (body.action === "archive") {
      const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_ARCHIVE);
      const expectedVersion = Number(body.expectedVersion);
      if (!Number.isInteger(expectedVersion)) throw new AdminAuthError("INVALID_REQUEST", "Product request is invalid.", 400);
      const product = await archiveProduct(prisma, principal, { productId, expectedVersion });
      return NextResponse.json({ product }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
    }
    if (body.action === "restore") {
      const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_RESTORE);
      const expectedVersion = Number(body.expectedVersion);
      if (!Number.isInteger(expectedVersion)) throw new AdminAuthError("INVALID_REQUEST", "Product request is invalid.", 400);
      const product = await restoreProductToDraft(prisma, principal, { productId, expectedVersion });
      return NextResponse.json({ product }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
    }
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CATALOG_UPDATE);
    const expectedVersion = Number(body.expectedVersion);
    if (!Number.isInteger(expectedVersion) || typeof body.name !== "string" || typeof body.handle !== "string" || typeof body.categoryId !== "string" || typeof body.productFamily !== "string") {
      throw new AdminAuthError("INVALID_REQUEST", "Product request is invalid.", 400);
    }
    const product = await updateProductBasics(prisma, principal, {
      productId,
      expectedVersion,
      name: body.name,
      handle: body.handle,
      categoryId: body.categoryId,
      productFamily: body.productFamily as never,
      description: typeof body.description === "string" ? body.description : undefined,
      customizationEligible: typeof body.customizationEligible === "string" ? body.customizationEligible === "true" : typeof body.customizationEligible === "boolean" ? body.customizationEligible : undefined,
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

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  return handleWrite(request, { params });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  return handleWrite(request, { params });
}
