-- Production checkout reset. CheckoutIntent.snapshot now holds the one neutral
-- AuthorizedCheckoutSnapshot contract. Existing experimental checkout rows are
-- intentionally not made compatible; no Order/catalog/customer/design data is
-- deleted by this migration.
ALTER TABLE "Customer" ADD COLUMN "stripeCustomerId" TEXT;
CREATE UNIQUE INDEX "Customer_stripeCustomerId_key" ON "Customer"("stripeCustomerId");

ALTER TABLE "CheckoutIntent" ADD COLUMN "purchaseFingerprint" TEXT;
CREATE INDEX "CheckoutIntent_purchaseFingerprint_idx" ON "CheckoutIntent"("purchaseFingerprint");
ALTER TABLE "CheckoutIntent" ADD COLUMN "checkoutMode" TEXT NOT NULL DEFAULT 'EMBEDDED';
ALTER TABLE "CheckoutIntent" ADD COLUMN "stripeCollectedSnapshot" JSONB;
