import "server-only";
import { prisma } from "@/lib/prisma";

export type AdminDashboardDto = Readonly<{
  verifiedOrders: number;
  ordersAwaitingFulfillment: number;
  paymentReviews: number;
  lowStockVariants: number;
  salesCents: number;
  currency: string;
  recentOrders: ReadonlyArray<Readonly<{ id: string; orderNumber: string; totalCents: number; createdAt: string; fulfillmentStatus: string }>>;
}>;

export const adminDashboardRepository = {
  async summary(): Promise<AdminDashboardDto> {
    const paid = { paymentEvent: { isNot: null } } as const;
    const [verifiedOrders, ordersAwaitingFulfillment, paymentReviews, lowStockVariants, sales, recent] = await Promise.all([
      prisma.order.count({ where: paid }),
      prisma.order.count({ where: { ...paid, fulfillmentStatus: "UNFULFILLED" } }),
      prisma.paymentRecord.count({ where: { status: "REVIEW_REQUIRED" } }),
      prisma.inventory.count({ where: { quantity: { lte: prisma.inventory.fields.lowStockThreshold } } }),
      prisma.order.aggregate({ where: paid, _sum: { totalCents: true } }),
      prisma.order.findMany({ where: paid, select: { id: true, orderNumber: true, totalCents: true, createdAt: true, fulfillmentStatus: true }, orderBy: { createdAt: "desc" }, take: 5 }),
    ]);
    return Object.freeze({ verifiedOrders, ordersAwaitingFulfillment, paymentReviews, lowStockVariants, salesCents: sales._sum.totalCents ?? 0, currency: "USD", recentOrders: recent.map((order) => Object.freeze({ ...order, createdAt: order.createdAt.toISOString() })) });
  },
};
