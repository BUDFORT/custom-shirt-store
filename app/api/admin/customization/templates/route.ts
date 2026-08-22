import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { createCustomizationTemplate } from "@/lib/admin/customization/templates/commands";

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CUSTOMIZATION_CREATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    if (typeof body.templateKey !== "string" || typeof body.displayName !== "string" || typeof body.productFamily !== "string" || typeof body.orientation !== "string") {
      throw new AdminAuthError("INVALID_REQUEST", "Template request is invalid.", 400);
    }
    if (typeof body.physicalWidthMm !== "string" && typeof body.physicalWidthMm !== "number") throw new AdminAuthError("INVALID_REQUEST", "Template request is invalid.", 400);
    if (typeof body.physicalHeightMm !== "string" && typeof body.physicalHeightMm !== "number") throw new AdminAuthError("INVALID_REQUEST", "Template request is invalid.", 400);
    if (!Array.isArray(body.printAreas)) throw new AdminAuthError("INVALID_REQUEST", "Template request is invalid.", 400);
    const template = await createCustomizationTemplate(principal, {
      templateKey: body.templateKey,
      displayName: body.displayName,
      productFamily: body.productFamily as never,
      orientation: body.orientation as never,
      physicalWidthMm: body.physicalWidthMm as never,
      physicalHeightMm: body.physicalHeightMm as never,
      decorationMethod: typeof body.decorationMethod === "string" ? body.decorationMethod : "",
      outputMetadata: body.outputMetadata ?? null,
      customerMockups: body.customerMockups ?? null,
      printAreas: body.printAreas.map((area) => ({
        printAreaKey: String((area as Record<string, unknown>).printAreaKey ?? ""),
        displayName: String((area as Record<string, unknown>).displayName ?? ""),
        surfaceKey: String((area as Record<string, unknown>).surfaceKey ?? ""),
        physicalWidthMm: (area as Record<string, unknown>).physicalWidthMm as never,
        physicalHeightMm: (area as Record<string, unknown>).physicalHeightMm as never,
        sortOrder: Number((area as Record<string, unknown>).sortOrder ?? 0),
      })),
    });
    return NextResponse.json({ template }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
