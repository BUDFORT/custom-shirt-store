import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCurrentCustomer } from "@/lib/customer-auth/require-current-customer";
import { designAssetStorage } from "@/lib/designs/storage/index";

export async function GET(_: Request, { params }: { params: Promise<{ designId: string; assetId: string }> }) {
  try {
    const customer = await requireCurrentCustomer("/account/login?callbackUrl=%2Faccount%2Fdesigns");
    const { designId, assetId } = await params;
    const design = await prisma.design.findFirst({
      where: {
        id: designId,
        customerId: customer.id,
        savedAt: { not: null },
        assetMemberships: { some: { assetId } },
      },
      select: { id: true },
    });
    if (!design) return NextResponse.json({ error: { message: "Asset not found." } }, { status: 404 });
    const asset = await prisma.uploadedAsset.findUnique({ where: { id: assetId }, select: { storageKey: true, contentType: true } });
    if (!asset) return NextResponse.json({ error: { message: "Asset not found." } }, { status: 404 });
    const stored = await designAssetStorage().read(asset.storageKey);
    return new NextResponse(new Uint8Array(stored.bytes), { status: 200, headers: { "Content-Type": stored.contentType, "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Asset could not be loaded.";
    return NextResponse.json({ error: { message } }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
}
