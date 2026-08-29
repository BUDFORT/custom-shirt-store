import "server-only";
import { prisma } from "@/lib/prisma";
import { durableOrderPaymentRecordWhere, fulfillableOrderPaymentRecordWhere } from "@/lib/orders/durable-order";

export type AdminDashboardDto = Readonly<{
  verifiedOrders: number;
  ordersAwaitingFulfillment: number;
  paymentReviews: number;
  lowStockVariants: number;
  reconciliationMismatches: number;
  recentPurchaseReceipts: number;
  salesCents: number;
  currency: string;
  recentOrders: ReadonlyArray<Readonly<{ id: string; orderNumber: string; totalCents: number; createdAt: string; fulfillmentStatus: string }>>;
}>;

export const adminDashboardRepository = {
  async summary(): Promise<AdminDashboardDto> {
    const durable = { paymentRecord: durableOrderPaymentRecordWhere() } as const;
    const fulfillable = { paymentRecord: fulfillableOrderPaymentRecordWhere() } as const;
    const [verifiedOrders, ordersAwaitingFulfillment, paymentReviews, lowStockVariants, reconciliationMismatches, recentPurchaseReceipts, sales, recent] = await Promise.all([
      prisma.order.count({ where: durable }),
      prisma.order.count({ where: { ...fulfillable, fulfillmentStatus: "UNFULFILLED" } }),
      prisma.paymentRecord.count({ where: { status: "REVIEW_REQUIRED" } }),
      prisma.inventory.count({ where: { quantity: { lte: prisma.inventory.fields.lowStockThreshold } } }),
      prisma.$queryRaw<Array<{ count: bigint }>>`SELECT COUNT(*)::bigint AS count FROM "Inventory" i LEFT JOIN LATERAL (SELECT "balanceAfter" FROM "InventoryTransaction" t WHERE t."productVariantId"=i."productVariantId" ORDER BY t."createdAt" DESC,t."id" DESC LIMIT 1) latest ON true WHERE latest."balanceAfter" IS NULL OR latest."balanceAfter" <> i."quantity"`,
      prisma.purchaseReceipt.count({ where: { receivedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } }),
      prisma.order.aggregate({ where: durable, _sum: { totalCents: true } }),
      prisma.order.findMany({ where: durable, select: { id: true, orderNumber: true, totalCents: true, createdAt: true, fulfillmentStatus: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5 }),
    ]);
    return Object.freeze({ verifiedOrders, ordersAwaitingFulfillment, paymentReviews, lowStockVariants, reconciliationMismatches: Number(reconciliationMismatches[0]?.count ?? 0), recentPurchaseReceipts, salesCents: sales._sum.totalCents ?? 0, currency: "USD", recentOrders: recent.map((order) => Object.freeze({ ...order, createdAt: order.createdAt.toISOString() })) });
  },
};
