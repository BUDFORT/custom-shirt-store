import { NextResponse } from "next/server";
import type { Design } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCurrentCustomer } from "@/lib/customer-auth/require-current-customer";

type SavedDesignDetail = Pick<Design, "id" | "title" | "productId" | "productVariantId" | "configuration"> & {
  product: { slug: string };
};

const designClient = prisma.design as unknown as {
  findFirst(input: {
    where: { id: string; customerId: string; savedAt: { not: null } };
    select: {
      id: true;
      title: true;
      productId: true;
      productVariantId: true;
      product: { select: { slug: true } };
      configuration: true;
    };
  }): Promise<SavedDesignDetail | null>;
};

export async function GET(_: Request, { params }: { params: Promise<{ designId: string }> }) {
  try {
    const customer = await requireCurrentCustomer("/account/login?callbackUrl=%2Faccount%2Fdesigns");
    const { designId } = await params;
    const design = await designClient.findFirst({
      where: { id: designId, customerId: customer.id, savedAt: { not: null } },
      select: {
        id: true,
        title: true,
        productId: true,
        productVariantId: true,
        product: { select: { slug: true } },
        configuration: true,
      },
    });
    if (!design) return NextResponse.json({ error: { message: "Design not found." } }, { status: 404 });
    return NextResponse.json({ design }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The design could not be loaded.";
    return NextResponse.json({ error: { message } }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
}
