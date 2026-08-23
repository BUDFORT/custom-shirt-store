import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { prisma } from "@/lib/prisma";
import { initializeVariantInventory } from "@/lib/inventory/initialization";

export async function POST(request: NextRequest, { params }: { params: Promise<unknown> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.INVENTORY_INITIALIZE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AdminAuthError("INVALID_REQUEST", "JSON content is required.", 400);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    if (typeof body.initialQuantity !== "number" || typeof body.lowStockThreshold !== "number") throw new AdminAuthError("INVALID_REQUEST", "Initialization request is invalid.", 400);
    const { variantId } = await params as { variantId: string };
    const inventory = await initializeVariantInventory(prisma, principal, {
      variantId,
      initialQuantity: body.initialQuantity,
      lowStockThreshold: body.lowStockThreshold,
      reason: typeof body.reason === "string" ? body.reason : undefined,
    });
    return NextResponse.json({ inventory }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError && error.code === "CONFLICT" && error.message === "Inventory has already been initialized for this variant.") {
      return NextResponse.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers: { "Cache-Control": "private, no-store" } });
    }
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
