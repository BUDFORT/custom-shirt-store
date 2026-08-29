import { NextResponse } from "next/server";
import { requireCurrentCustomerApi } from "@/lib/customer-auth/require-current-customer-api";
import { customerReorderService } from "@/lib/customer/orders/reorder";

export const dynamic = "force-dynamic";

const notFound = () => NextResponse.json({ error: { message: "Order not found." } }, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function POST(_: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const customer = await requireCurrentCustomerApi();
  if (!customer) return NextResponse.json({ error: { message: "Sign in required." } }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const { orderId } = await params;
  const reorder = await customerReorderService.prepare(orderId, customer.id);
  if (!reorder) return notFound();
  return NextResponse.json(reorder, { headers: { "Cache-Control": "no-store" } });
}
