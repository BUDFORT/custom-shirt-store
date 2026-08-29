import type { Prisma } from "../generated/prisma/client.ts";
import { PaymentRecordStatus } from "../generated/prisma/enums.ts";

export const DURABLE_ORDER_PAYMENT_STATUSES = [
  PaymentRecordStatus.ORDER_CREATED,
  PaymentRecordStatus.REFUND_REQUIRED,
  PaymentRecordStatus.REFUNDED,
] as const;

export const FULFILLABLE_ORDER_PAYMENT_STATUSES = [PaymentRecordStatus.ORDER_CREATED] as const;

export function isFulfillableOrderPaymentStatus(status: PaymentRecordStatus): boolean {
  return (FULFILLABLE_ORDER_PAYMENT_STATUSES as readonly PaymentRecordStatus[]).includes(status);
}

export function durableOrderPaymentRecordWhere(): Prisma.PaymentRecordNullableScalarRelationFilter {
  return { is: { status: { in: [...DURABLE_ORDER_PAYMENT_STATUSES] } } };
}

export function fulfillableOrderPaymentRecordWhere(): Prisma.PaymentRecordNullableScalarRelationFilter {
  return { is: { status: { in: [...FULFILLABLE_ORDER_PAYMENT_STATUSES] } } };
}
