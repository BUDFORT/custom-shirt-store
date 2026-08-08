-- CreateIndex
-- This index was originally emitted before receivedAt existed in fresh databases.
-- IF NOT EXISTS preserves databases that applied the original migrations out of order.
CREATE INDEX IF NOT EXISTS "PaymentEvent_stripeCheckoutSessionId_receivedAt_idx"
ON "PaymentEvent"("stripeCheckoutSessionId", "receivedAt");
