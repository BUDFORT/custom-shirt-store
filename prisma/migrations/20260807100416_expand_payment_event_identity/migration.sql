-- DropIndex
DROP INDEX "PaymentEvent_stripeCheckoutSessionId_key";

-- CreateIndex
CREATE INDEX "PaymentEvent_stripeCheckoutSessionId_receivedAt_idx" ON "PaymentEvent"("stripeCheckoutSessionId", "receivedAt");
