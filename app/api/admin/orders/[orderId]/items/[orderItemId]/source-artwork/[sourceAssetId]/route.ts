import { NextRequest, NextResponse } from "next/server";
import { adminCookieName } from "@/lib/admin/auth/config";
import { requireAdminApiPermission } from "@/lib/admin/auth/authorize";
import { ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { sanitizedAdminError, AdminAuthError } from "@/lib/admin/auth/errors";
import { prisma } from "@/lib/prisma";
import { designAssetStorage } from "@/lib/designs/storage";
import { hashArtifactBytes } from "@/lib/production-artifacts/domain";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const ID = /^[A-Za-z0-9_-]{8,64}$/;

export async function GET(request: NextRequest, { params }: { params: Promise<{ orderId: string; orderItemId: string; sourceAssetId: string }> }) {
  let principal;
  try {
    principal = await requireAdminApiPermission(request.cookies.get(adminCookieName())?.value, ADMIN_PERMISSIONS.ORDERS_ARTIFACTS_READ);
    const { orderId, orderItemId, sourceAssetId } = await params;
    if (![orderId, orderItemId, sourceAssetId].every((value) => ID.test(value))) throw new AdminAuthError("ORDER_NOT_FOUND", "Artwork is unavailable.", 404);
    const reference = await prisma.orderItemAssetReference.findFirst({
      where: { orderItemId, sourceAssetId, orderItem: { orderId } },
      select: {
        sourceAssetId: true,
        sha256: true,
        sourceDesignId: true,
        sourceDesignVersion: true,
        designSnapshotHash: true,
        logicalKey: true,
        orderItem: {
          select: {
            designSnapshot: true,
            productNameSnapshot: true,
          },
        },
      },
    });
    if (!reference) throw new AdminAuthError("ORDER_NOT_FOUND", "Artwork is unavailable.", 404);
    const asset = await prisma.uploadedAsset.findUnique({
      where: { id: sourceAssetId },
      select: { storageKey: true, fileName: true, contentType: true, byteSize: true, sha256: true },
    });
    if (!asset) throw new AdminAuthError("ORDER_NOT_FOUND", "Artwork is unavailable.", 404);
    const stored = await designAssetStorage().read(asset.storageKey);
    if (stored.contentType !== asset.contentType || stored.bytes.length !== asset.byteSize || hashArtifactBytes(stored.bytes) !== asset.sha256) {
      throw new AdminAuthError("ADMIN_UNAVAILABLE", "Artwork integrity verification failed.", 503);
    }
    const preview = request.nextUrl.searchParams.get("preview") === "1" && ["image/png", "image/jpeg"].includes(asset.contentType);
    const disposition = preview ? "inline" : `attachment; filename*=UTF-8''${encodeURIComponent(asset.fileName)}`;
    console.info(JSON.stringify({ eventName: "order_item_source_artwork.download", sourceAssetId, orderId, orderItemId, adminSubject: principal.subject, outcome: "success" }));
    return new NextResponse(new Uint8Array(stored.bytes), { headers: { ...headers, "Content-Type": asset.contentType, "Content-Disposition": disposition } });
  } catch (error) {
    const safe = sanitizedAdminError(error);
    console.info(JSON.stringify({ eventName: "order_item_source_artwork.download", adminSubject: principal?.subject ?? "unauthenticated", outcome: "denied", failureCode: safe.code }));
    return NextResponse.json({ error: { message: safe.message } }, { status: safe.status, headers });
  }
}
