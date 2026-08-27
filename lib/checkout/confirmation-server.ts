import "server-only";
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { parseCheckoutIntentSnapshot, type CheckoutIntentSnapshotV4 } from "../payments/stripe/checkout-intent.ts";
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
  if (!intent.cartId || !intent.cartRevision) return null;
  const snapshot = parseCheckoutIntentSnapshot(intent.snapshot);
  if (snapshot.schemaVersion !== 4) return null;
  const v4 = snapshot as CheckoutIntentSnapshotV4;
  return {
    cartId: intent.cartId,
    cartRevision: intent.cartRevision,
    lines: (v4.items as Array<{ lineId: string; quantity: number }>).map((item) => ({ lineId: item.lineId, quantity: item.quantity })),
  };
}

export async function findConfirmationOrder(database: ConfirmationDatabase, orderId: string) {
  const order = await database.order.findUnique({ where: { id: orderId }, select: confirmationOrderSelect });
  return order ? projectConfirmationOrder(order) : null;
}
