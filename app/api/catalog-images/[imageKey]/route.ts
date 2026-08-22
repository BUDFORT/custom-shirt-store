import { NextResponse } from "next/server";
import { catalogImageStorage } from "@/lib/catalog-images/storage";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ imageKey: string }> }) {
  const { imageKey } = await params;
  const storage = catalogImageStorage();
  const image = await storage.read(imageKey).catch(() => null);
  if (!image) return NextResponse.json({ error: { code: "NOT_FOUND", message: "The image could not be found." } }, { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
  return new NextResponse(image.bytes, { status: 200, headers: { "Content-Type": image.contentType, "Cache-Control": "public, max-age=31536000, immutable" } });
}
