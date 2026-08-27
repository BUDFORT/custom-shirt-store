import "server-only";
import { prisma } from "@/lib/prisma";
import { getCurrentCustomer } from "@/lib/customer-auth/session";
const sessionPattern = /^cs_(?:test|live)_[A-Za-z0-9_]{8,}$/;
export async function GET(request: Request) {
  const sessionId = new URL(request.url).searchParams.get("session_id") ?? "";
  if (!sessionPattern.test(sessionId)) return Response.json({ status: "PROCESSING" }, { status: 400 });
  const customer = await getCurrentCustomer();
  const intent = await prisma.checkoutIntent.findUnique({ where: { stripeCheckoutSessionId: sessionId }, select: { status: true, customerId: true, customerEmail: true, paymentRecord: { select: { status: true, order: { select: { id: true } } } } } });
  if (!intent || (customer && intent.customerId ? intent.customerId !== customer.id : customer && intent.customerEmail !== customer.email)) return Response.json({ status: "PROCESSING" }, { headers: { "Cache-Control": "no-store" } });
  if (intent.status === "REVIEW_REQUIRED" || ["REVIEW_REQUIRED", "REFUND_REQUIRED"].includes(intent.paymentRecord?.status ?? "")) return Response.json({ status: "PROCESSING" }, { headers: { "Cache-Control": "no-store" } });
  const orderId = intent.paymentRecord?.order?.id;
  if (!orderId) return Response.json({ status: "PROCESSING" }, { headers: { "Cache-Control": "no-store" } });
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { orderNumber: true, createdAt: true, currency: true, subtotalCents: true, shippingCents: true, taxCents: true, totalCents: true, shippingServiceName: true, shippingDestinationRegion: true, shippingDestinationCountryCode: true, customerId: true, shippingAddress: { select: { city: true, region: true, postalCode: true, countryCode: true } }, items: { select: { productVariantId: true, productNameSnapshot: true, variantDescriptionSnapshot: true, quantity: true, lineTotalCents: true, designId: true }, orderBy: { createdAt: "asc" } } } });
  return order && (intent.status === "ORDER_CREATED" || intent.paymentRecord?.status === "ORDER_CREATED") ? Response.json({ status: "PAID_ORDER_READY", order }, { headers: { "Cache-Control": "no-store" } }) : Response.json({ status: "PROCESSING" }, { headers: { "Cache-Control": "no-store" } });
}
