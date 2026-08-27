-- Add nullable cart identity columns for future checkout cleanup/idempotency diagnostics.
ALTER TABLE "CheckoutIntent" ADD COLUMN "cartId" TEXT;
ALTER TABLE "CheckoutIntent" ADD COLUMN "cartRevision" INTEGER;

CREATE INDEX "CheckoutIntent_cartId_cartRevision_idx" ON "CheckoutIntent"("cartId", "cartRevision");
