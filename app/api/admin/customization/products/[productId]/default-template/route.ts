import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { assignProductCustomizationTemplate } from "@/lib/admin/customization/assignments";

export async function POST(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CUSTOMIZATION_ASSIGN);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    if (typeof body.templateId !== "string") throw new AdminAuthError("INVALID_REQUEST", "Template request is invalid.", 400);
    const { productId } = await params;
    await assignProductCustomizationTemplate(principal, productId, body.templateId);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
