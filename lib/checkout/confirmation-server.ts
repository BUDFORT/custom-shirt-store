import "server-only";
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { parseAuthorizedCheckoutSnapshot } from "../payments/stripe/checkout-intent.ts";
import type { ConfirmationOrder, PurchasedCartIdentity } from "./confirmation.ts";

export const confirmationOrderSelect = {
  orderNumber: true,
  createdAt: true,
  currency: true,
  subtotalCents: true,
  shippingCents: true,
  taxCents: true,
  totalCents: true,
  shippingServiceName: true,
  shippingDestinationRegion: true,
  shippingDestinationCountryCode: true,
  customerId: true,
  shippingAddress: { select: { city: true, region: true, postalCode: true, countryCode: true } },
  items: { select: { productVariantId: true, productNameSnapshot: true, variantDescriptionSnapshot: true, quantity: true, lineTotalCents: true, designId: true }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.OrderSelect;

export type ConfirmationOrderRecord = Prisma.OrderGetPayload<{ select: typeof confirmationOrderSelect }>;
type CheckoutIntentWithSnapshot = { cartId: string | null; cartRevision: number | null; snapshot: unknown };
type ConfirmationDatabase = Pick<PrismaClient, "order">;

export function projectConfirmationOrder(order: ConfirmationOrderRecord): ConfirmationOrder {
  return {
    ...order,
    createdAt: order.createdAt.toISOString(),
  };
}

export function projectPurchasedCart(intent: CheckoutIntentWithSnapshot): PurchasedCartIdentity | null {
  if (!intent.cartId) return null;
  const snapshot = parseAuthorizedCheckoutSnapshot(intent.snapshot);
  const stableLineId = (line: (typeof snapshot.lines)[number]) => {
    if (line.lineId) return line.lineId;
    try {
      const identity: unknown = JSON.parse(line.lineIdentity);
      if (!Array.isArray(identity) || identity.length !== 3 || typeof identity[0] !== "string" || !identity[0] || identity[1] !== line.productVariantId || identity[2] !== line.designId) return null;
      return identity[0];
    } catch {
      return null;
    }
  };
  const lines = snapshot.lines.map((line) => ({ lineId: stableLineId(line), quantity: line.quantity }));
  if (lines.some((line) => line.lineId === null)) return null;
  return {
    cartId: intent.cartId,
    cartRevision: intent.cartRevision ?? snapshot.cartRevision ?? 1,
    lines: lines as PurchasedCartIdentity["lines"],
  };
}

export async function findConfirmationOrder(database: ConfirmationDatabase, orderId: string) {
  const order = await database.order.findUnique({ where: { id: orderId }, select: confirmationOrderSelect });
  return order ? projectConfirmationOrder(order) : null;
}
