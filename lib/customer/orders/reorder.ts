import "server-only";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { prisma } from "../../prisma.ts";
import { DURABLE_PAYMENT_RECORD_STATUSES } from "./repository.ts";
import type { CustomerReorderDto } from "./reorder-types.ts";

const reorderSelect = {
  id: true,
  items: {
    select: {
      id: true,
      productVariantId: true,
      designId: true,
      quantity: true,
      productNameSnapshot: true,
      variantDescriptionSnapshot: true,
      unitPriceCents: true,
    },
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
  },
} satisfies Prisma.OrderSelect;

type ReorderRecord = Prisma.OrderGetPayload<{ select: typeof reorderSelect }>;

function projectOrder(row: ReorderRecord): CustomerReorderDto {
  return Object.freeze({
    orderId: row.id,
    items: Object.freeze(row.items.map((item) => {
      const separator = item.variantDescriptionSnapshot.indexOf(" /");
      const historicalColor = separator >= 0 ? item.variantDescriptionSnapshot.slice(0, separator) : item.variantDescriptionSnapshot;
      const historicalSize = separator >= 0 ? item.variantDescriptionSnapshot.slice(separator + 3) : "";
      return Object.freeze({
        orderItemId: item.id,
        variantId: item.productVariantId,
        designId: item.designId,
        quantity: item.quantity,
        historicalName: item.productNameSnapshot,
        historicalVariant: item.variantDescriptionSnapshot,
        historicalColor,
        historicalSize,
        historicalUnitPriceCents: item.unitPriceCents,
      });
    })),
  });
}

export function createCustomerReorderService(database: Pick<PrismaClient, "order">) {
  return {
    async prepare(orderId: string, customerId: string): Promise<CustomerReorderDto | null> {
      const row = await database.order.findFirst({
        where: {
          id: orderId,
          customerId,
          paymentRecord: { is: { status: { in: [...DURABLE_PAYMENT_RECORD_STATUSES] } } },
        },
        select: reorderSelect,
      });
      return row ? projectOrder(row) : null;
    },
  };
}

export const customerReorderService = createCustomerReorderService(prisma);
