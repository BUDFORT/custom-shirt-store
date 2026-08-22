import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { addCustomizationPrintArea } from "@/lib/admin/customization/templates/commands";

export async function POST(request: NextRequest, { params }: { params: Promise<{ templateId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.CUSTOMIZATION_UPDATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const { templateId } = await params;
    const area = await addCustomizationPrintArea(principal, { templateId, printAreaId: randomUUID(), printAreaKey: String(body.printAreaKey ?? ""), displayName: String(body.displayName ?? ""), surfaceKey: String(body.surfaceKey ?? ""), physicalWidthMm: Number(body.physicalWidthMm), physicalHeightMm: Number(body.physicalHeightMm), normalizedBounds: body.normalizedBounds ?? { x: 0, y: 0, width: 1, height: 1 }, allowedLayerTypes: Array.isArray(body.allowedLayerTypes) ? body.allowedLayerTypes.filter((value): value is string => typeof value === "string") : ["artwork", "text"], sortOrder: Number(body.sortOrder ?? 0) });
    return NextResponse.json({ area }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
