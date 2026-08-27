-- CX4-A: harden CheckoutIntent as the durable production checkout attempt.
ALTER TYPE "CheckoutIntentStatus" ADD VALUE 'ORDER_CREATED';
ALTER TYPE "CheckoutIntentStatus" ADD VALUE 'REVIEW_REQUIRED';

ALTER TABLE "CheckoutIntent" ADD COLUMN "customerId" TEXT;
ALTER TABLE "CheckoutIntent" ADD COLUMN "stripeCheckoutSessionExpiresAt" TIMESTAMP(3);

CREATE INDEX "CheckoutIntent_customerId_idx" ON "CheckoutIntent"("customerId");
CREATE INDEX "CheckoutIntent_stripeCheckoutSessionExpiresAt_idx" ON "CheckoutIntent"("stripeCheckoutSessionExpiresAt");

ALTER TABLE "CheckoutIntent"
ADD CONSTRAINT "CheckoutIntent_customerId_fkey"
FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
