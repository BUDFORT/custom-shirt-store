import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { updateCustomizationTemplateMockups } from "@/lib/admin/customization/templates/commands";

function parseMockupPayload(value: unknown) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object" || Array.isArray(value)) throw new AdminAuthError("INVALID_REQUEST", "Mockup payload is invalid.", 400);
  return value;
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ templateId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CUSTOMIZATION_UPDATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AdminAuthError("INVALID_REQUEST", "JSON content is required.", 400);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const { templateId } = await params;
    if (Object.keys(body).some((key) => !["csrfToken", "customerMockups"].includes(key))) throw new AdminAuthError("INVALID_REQUEST", "Template request is invalid.", 400);
    const template = await updateCustomizationTemplateMockups(principal, { templateId, customerMockups: parseMockupPayload(body.customerMockups) });
    return NextResponse.json({ template }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
