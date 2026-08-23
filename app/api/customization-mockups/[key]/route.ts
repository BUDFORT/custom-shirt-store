import { NextResponse } from "next/server";
import { AdminAuthError, sanitizedAdminError } from "@/lib/admin/auth/errors";
import { mockupStorage } from "@/lib/admin/customization/templates/mockup-storage";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await params;
    if (!key) throw new AdminAuthError("NOT_FOUND", "The mockup could not be found.", 404);
    const asset = await mockupStorage().read(key);
    return new NextResponse(asset.bytes, { headers: { "Content-Type": asset.contentType, "Cache-Control": "private, no-store" } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers: { "Cache-Control": "private, no-store" } });
  }
}
