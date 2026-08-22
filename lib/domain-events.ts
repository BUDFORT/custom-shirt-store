import "server-only";
import type { PrismaClient } from "./generated/prisma/client.ts";

export type DomainEventMap = {
  "order.paid": { orderId: string; orderNumber: string };
  "order.fulfillment_changed": { orderId: string; fromStatus: string; toStatus: string; actorSubject: string };
  "payment.verified": { paymentRecordId: string; checkoutIntentId: string };
  "design.saved": { designId: string; productId: string; variantId: string; version: number };
  "inventory.received": { variantId: string; quantity: number; transactionId: string };
  "inventory.adjusted": { variantId: string; delta: number; transactionId: string };
  "inventory.returned": { variantId: string; quantity: number; transactionId: string };
  "inventory.damaged": { variantId: string; quantity: number; transactionId: string };
};
export type DomainEventType = keyof DomainEventMap;
type Database = Pick<PrismaClient, "domainEvent">;

export async function publishDomainEvent<T extends DomainEventType>(database: Database, input: Readonly<{
  eventKey: string;
  eventType: T;
  aggregateType: string;
  aggregateId: string;
  payload: DomainEventMap[T];
  occurredAt?: Date;
}>): Promise<void> {
  await database.domainEvent.create({
    data: {
      eventKey: input.eventKey,
      eventType: input.eventType,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      payload: input.payload,
      occurredAt: input.occurredAt,
    },
  });
}
