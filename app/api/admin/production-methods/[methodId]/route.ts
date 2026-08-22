import { NextRequest, NextResponse } from "next/server";
import { adminCookieName, readAdminAuthConfig } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { validateSameOrigin, verifyCsrfToken } from "@/lib/admin/auth/csrf";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { enforceAdminRateLimit } from "@/lib/admin/auth/rate-limit";
import { archiveProductionMethod, restoreProductionMethod, updateProductionMethod } from "@/lib/production-methods/admin";

async function readBody(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) return request.json();
  const form = await request.formData();
  return Object.fromEntries(form.entries());
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ methodId: string }> }) {
  try {
    const token = request.cookies.get(adminCookieName())?.value;
    const principal = await requireAdminApiPermission(token, ADMIN_PERMISSIONS.PRODUCTION_METHODS_UPDATE);
    enforceAdminRateLimit(request, "write");
    if (!validateSameOrigin(request)) throw new AdminAuthError("FORBIDDEN", "The request origin could not be verified.", 403);
    const body = await readBody(request) as Record<string, unknown>;
    if (typeof body.csrfToken !== "string" || !verifyCsrfToken(body.csrfToken, token!, readAdminAuthConfig().sessionSecret)) throw new AdminAuthError("FORBIDDEN", "The request could not be verified.", 403);
    const { methodId } = await params;
    if (String(body.action ?? "") === "archive") {
      const method = await archiveProductionMethod(principal, methodId, Number(body.expectedVersion));
      return NextResponse.json({ method }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
    }
    if (String(body.action ?? "") === "restore") {
      const method = await restoreProductionMethod(principal, methodId, Number(body.expectedVersion));
      return NextResponse.json({ method }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
    }
    const method = await updateProductionMethod(principal, { methodId, expectedVersion: Number(body.expectedVersion), code: String(body.code ?? ""), name: String(body.name ?? ""), description: typeof body.description === "string" ? body.description : undefined });
    return NextResponse.json({ method }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ methodId: string }> }) {
  return PATCH(request, context);
}
