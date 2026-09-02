import type { CustomerNotificationType, PrismaClient } from "../../generated/prisma/client.ts";
import { productionArtifactMode } from "../../production-artifacts/config.ts";
import type { AdminPrincipal } from "../auth/types.ts";
import { AdminAuthError } from "../auth/errors.ts";
import { isValidTransition } from "./status.ts";
import type { FulfillmentStatus } from "./types.ts";
import { durableOrderPaymentRecordWhere, isFulfillableOrderPaymentStatus } from "../../orders/durable-order.ts";

export function createAdminOrdersService(database: PrismaClient) {
  return {
    async recordShipment(input: { orderNumber: string; expectedVersion: number; shipment: { carrier: string; trackingNumber: string; trackingUrl: string | null } }, principal: AdminPrincipal) {
      if (principal.role !== "ADMIN") throw new AdminAuthError("FORBIDDEN", "Admin authorization is required.", 403);
      try { return await database.$transaction(async (tx) => {
        const order = await tx.order.findFirst({ where: { orderNumber: input.orderNumber, paymentRecord: durableOrderPaymentRecordWhere() }, select: { id: true, orderNumber: true, email: true, fulfillmentStatus: true, version: true } });
        if (!order) throw new AdminAuthError("ORDER_NOT_FOUND", "Verified order was not found.", 404);
        if (order.fulfillmentStatus !== "SHIPPED") throw new AdminAuthError("INVALID_TRANSITION", "Additional tracking can only be added to a shipped order.", 409);
        if (order.version !== input.expectedVersion) throw new AdminAuthError("STALE_ORDER", "This order changed in another session. Refresh and try again.", 409);
        const now = new Date(); const updated = await tx.order.updateMany({ where: { id: order.id, version: input.expectedVersion }, data: { version: { increment: 1 } } });
        if (updated.count !== 1) throw new AdminAuthError("STALE_ORDER", "This order changed in another session. Refresh and try again.", 409);
        await tx.orderShipment.create({ data: { orderId: order.id, ...input.shipment, shippedAt: now } });
        await tx.customerNotificationOutbox.create({ data: { orderId: order.id, type: "SHIPPED", orderVersion: input.expectedVersion + 1, recipientEmail: order.email, payload: { orderNumber: order.orderNumber, fulfillmentStatus: "SHIPPED", occurredAt: now.toISOString(), shipment: input.shipment } } });
        return Object.freeze({ orderNumber: order.orderNumber, version: input.expectedVersion + 1 });
      }); } catch (error) { if (error instanceof AdminAuthError) throw error; throw new AdminAuthError("DATABASE_UNAVAILABLE", "The shipment tracking update could not be completed.", 503); }
    },
    async transition(input: { orderNumber: string; toStatus: FulfillmentStatus; expectedVersion: number; shipment?: { carrier: string; trackingNumber: string; trackingUrl: string | null } }, principal: AdminPrincipal) {
      if (principal.role !== "ADMIN") throw new AdminAuthError("FORBIDDEN", "Admin authorization is required.", 403);
      if (input.toStatus === "SHIPPED" && !input.shipment) throw new AdminAuthError("TRACKING_REQUIRED", "A carrier and tracking number are required before marking an order shipped.", 400);
      if (input.toStatus !== "SHIPPED" && input.shipment) throw new AdminAuthError("INVALID_REQUEST", "Shipment tracking can only be recorded when marking an order shipped.", 400);
      try {
        return await database.$transaction(async (tx) => {
          const order = await tx.order.findFirst({
            where: { orderNumber: input.orderNumber, paymentRecord: durableOrderPaymentRecordWhere() },
            select: { id: true, orderNumber: true, email: true, status: true, fulfillmentStatus: true, version: true, paymentRecord: { select: { status: true } } },
          });
          if (!order) throw new AdminAuthError("ORDER_NOT_FOUND", "Verified order was not found.", 404);
          if (!order.paymentRecord || !isFulfillableOrderPaymentStatus(order.paymentRecord.status)) {
            throw new AdminAuthError("ORDER_NOT_FULFILLABLE", "This order is not eligible for fulfillment progression.", 409);
          }
          if (order.version !== input.expectedVersion) throw new AdminAuthError("STALE_ORDER", "This order changed in another session. Refresh and try again.", 409);
          if (!isValidTransition(order.fulfillmentStatus, input.toStatus)) throw new AdminAuthError("INVALID_TRANSITION", "That fulfillment transition is not allowed.", 409);
          if (input.toStatus === "IN_PRODUCTION" && productionArtifactMode() === "required") {
            const customItems = await tx.orderItem.findMany({
              where: { orderId: order.id, designId: { not: null } },
              select: { productionArtifacts: { select: { status: true } } },
            });
            if (customItems.some((item) => item.productionArtifacts.length === 0 || item.productionArtifacts.some((artifact) => artifact.status !== "READY"))) {
              throw new AdminAuthError("ARTIFACTS_NOT_READY", "Production artwork must be ready before fulfillment can enter production.", 409);
            }
          }
          const now = new Date();
          const updated = await tx.order.updateMany({
            where: { id: order.id, version: input.expectedVersion, fulfillmentStatus: order.fulfillmentStatus },
            data: { fulfillmentStatus: input.toStatus, fulfillmentUpdatedAt: now, version: { increment: 1 } },
          });
          if (updated.count !== 1) throw new AdminAuthError("STALE_ORDER", "This order changed in another session. Refresh and try again.", 409);
          if (input.shipment) {
            await tx.orderShipment.create({ data: { orderId: order.id, carrier: input.shipment.carrier, trackingNumber: input.shipment.trackingNumber, trackingUrl: input.shipment.trackingUrl, shippedAt: now } });
          }
          await tx.orderFulfillmentEvent.create({
            data: { orderId: order.id, fromStatus: order.fulfillmentStatus, toStatus: input.toStatus, actorSubject: principal.subject, orderVersion: input.expectedVersion + 1 },
          });
          await tx.customerNotificationOutbox.create({
            data: {
              orderId: order.id,
              type: input.toStatus as CustomerNotificationType,
              orderVersion: input.expectedVersion + 1,
              recipientEmail: order.email,
              payload: { orderNumber: order.orderNumber, fulfillmentStatus: input.toStatus, occurredAt: now.toISOString(), ...(input.shipment ? { shipment: input.shipment } : {}) },
            },
          });
          return Object.freeze({ orderNumber: order.orderNumber, fulfillmentStatus: input.toStatus, fulfillmentUpdatedAt: now.toISOString(), version: input.expectedVersion + 1 });
        });
      } catch (error) {
        if (error instanceof AdminAuthError) throw error;
        throw new AdminAuthError("DATABASE_UNAVAILABLE", "The fulfillment update could not be completed.", 503);
      }
    },
  };
}
