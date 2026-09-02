import "server-only";
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { orderConfirmationMessage, transactionalEmailProvider, type OrderConfirmationEmail, type TransactionalEmailProvider } from "./service.ts";

const RETRY_DELAYS_MS = [60_000, 300_000, 1_800_000, 7_200_000, 86_400_000];
const errorText = (error: unknown) => (error instanceof Error ? error.message : "Email delivery failed.").slice(0, 500);
const retryAt = (attempt: number, now: Date) => new Date(now.getTime() + RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]);
type EmailPayload = { kind: "ORDER_CONFIRMED"; order: OrderConfirmationEmail };
const payload = (value: unknown): EmailPayload | null => value && typeof value === "object" && (value as { kind?: unknown }).kind === "ORDER_CONFIRMED" ? value as EmailPayload : null;

export function createCustomerEmailOutbox(database: Pick<PrismaClient, "customerNotificationOutbox">, provider: TransactionalEmailProvider = transactionalEmailProvider()) {
  return {
    async deliverBatch(limit = 25, now = new Date()) {
      const eligible: Prisma.CustomerNotificationOutboxWhereInput = { OR: [{ status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: now } }, { status: "PROCESSING", processingAt: { lt: new Date(now.getTime() - 15 * 60_000) } }] };
      const rows = await database.customerNotificationOutbox.findMany({ where: eligible, orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }], take: limit, select: { id: true, type: true, recipientEmail: true, payload: true, attemptCount: true } });
      let sent = 0, failed = 0;
      for (const row of rows) {
        const claimed = await database.customerNotificationOutbox.updateMany({ where: { id: row.id, ...eligible }, data: { status: "PROCESSING", processingAt: now } });
        if (!claimed.count) continue;
        try {
          const data = payload(row.payload);
          if (!data || row.type !== "ORDER_CONFIRMED") throw new Error("Unsupported customer notification payload.");
          await provider.send(orderConfirmationMessage(row.recipientEmail, data.order));
          await database.customerNotificationOutbox.update({ where: { id: row.id }, data: { status: "SENT", sentAt: new Date(), processingAt: null, lastError: null } });
          sent++;
        } catch (error) {
          const attemptCount = row.attemptCount + 1;
          await database.customerNotificationOutbox.update({ where: { id: row.id }, data: { status: "FAILED", attemptCount, processingAt: null, lastError: errorText(error), nextAttemptAt: retryAt(attemptCount, now) } });
          failed++;
        }
      }
      return Object.freeze({ attempted: rows.length, sent, failed });
    },
  };
}
