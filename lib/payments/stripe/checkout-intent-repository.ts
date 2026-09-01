import "server-only";
import { prisma } from "../../prisma.ts";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { AuthorizedCheckoutSnapshot } from "./checkout-intent.ts";
import { checkoutSnapshotJson } from "./checkout-intent.ts";

type Writer = Pick<PrismaClient, "checkoutIntent">;
type Status = "CREATED" | "SESSION_CREATED" | "PAYMENT_RECEIVED" | "ORDER_CREATED" | "REVIEW_REQUIRED" | "SESSION_CREATION_FAILED";
async function transition(database: Writer, id: string, from: Status[], to: Status, data: Record<string, unknown> = {}) { const update = await database.checkoutIntent.updateMany({ where: { id, status: { in: from } }, data: { status: to, ...data } }); if (update.count) return; const current = await database.checkoutIntent.findUnique({ where: { id }, select: { status: true, paymentRecord: { select: { order: { select: { id: true } } } } } }); if (current?.status === to || (to === "ORDER_CREATED" && current?.status === "ORDER_CREATED" && current.paymentRecord?.order)) return; throw new Error(`Invalid CheckoutIntent transition ${current?.status ?? "MISSING"} -> ${to} for ${id}.`); }

export const checkoutIntentRepository = {
  create(input: { id: string; correlationId: string; idempotencyKeyHash: string; snapshotHash: string; snapshot: AuthorizedCheckoutSnapshot; expiresAt: Date }) { return prisma.checkoutIntent.create({ data: { id: input.id, status: "CREATED", source: "STOREFRONT", snapshotVersion: 0, snapshot: checkoutSnapshotJson(input.snapshot), snapshotHash: input.snapshotHash, purchaseFingerprint: input.snapshot.purchaseFingerprint, cartId: input.snapshot.cartId, cartRevision: input.snapshot.cartRevision, customerId: input.snapshot.customerId, customerEmail: "", currency: input.snapshot.currency, subtotalCents: input.snapshot.merchandiseSubtotalCents, totalCents: input.snapshot.merchandiseSubtotalCents, correlationId: input.correlationId, idempotencyKeyHash: input.idempotencyKeyHash, expiresAt: input.expiresAt }, select: { id: true } }); },
  linkSession(id: string, stripeCheckoutSessionId: string, stripeCheckoutSessionExpiresAt: Date | null = null) { return transition(prisma, id, ["CREATED", "SESSION_CREATION_FAILED"], "SESSION_CREATED", { stripeCheckoutSessionId, stripeCheckoutSessionExpiresAt }); },
  markSessionCreated(input: { id: string; stripeCheckoutSessionId: string; stripeCheckoutSessionExpiresAt: Date | null }) { return this.linkSession(input.id, input.stripeCheckoutSessionId, input.stripeCheckoutSessionExpiresAt); },
  markPaymentReceived(id: string) { return transition(prisma, id, ["CREATED", "SESSION_CREATED", "PAYMENT_RECEIVED"], "PAYMENT_RECEIVED"); },
  markOrderCreated(id: string) { return transition(prisma, id, ["PAYMENT_RECEIVED"], "ORDER_CREATED"); },
  markReviewRequired(id: string) { return transition(prisma, id, ["CREATED", "SESSION_CREATED", "PAYMENT_RECEIVED", "REVIEW_REQUIRED"], "REVIEW_REQUIRED"); },
  markSessionCreationFailed(id: string) { return prisma.checkoutIntent.updateMany({ where: { id, status: "CREATED" }, data: { status: "SESSION_CREATION_FAILED" } }); },
};
export const markPaymentReceived = (database: Writer, id: string) => transition(database, id, ["CREATED", "SESSION_CREATED", "PAYMENT_RECEIVED"], "PAYMENT_RECEIVED");
export const markSessionCreated = (database: Writer, input: { id: string; stripeCheckoutSessionId: string; stripeCheckoutSessionExpiresAt: Date | null }) => transition(database, input.id, ["CREATED", "SESSION_CREATION_FAILED"], "SESSION_CREATED", { stripeCheckoutSessionId: input.stripeCheckoutSessionId, stripeCheckoutSessionExpiresAt: input.stripeCheckoutSessionExpiresAt });
export const markOrderCreated = (database: Writer, id: string) => transition(database, id, ["PAYMENT_RECEIVED"], "ORDER_CREATED");
export const markReviewRequired = (database: Writer, id: string) => transition(database, id, ["CREATED", "SESSION_CREATED", "PAYMENT_RECEIVED", "REVIEW_REQUIRED"], "REVIEW_REQUIRED");
