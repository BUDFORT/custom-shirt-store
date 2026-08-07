-- CreateEnum
CREATE TYPE "CheckoutIntentStatus" AS ENUM ('CREATED', 'SESSION_CREATED', 'PAYMENT_RECEIVED', 'EXPIRED', 'CANCELLED', 'SESSION_CREATION_FAILED');

-- CreateEnum
CREATE TYPE "CheckoutIntentSource" AS ENUM ('STOREFRONT', 'RECOVERED_STRIPE');

-- CreateEnum
CREATE TYPE "PaymentRecordStatus" AS ENUM ('RECEIVED', 'ORDER_CREATED', 'REVIEW_REQUIRED', 'REFUND_REQUIRED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentReviewReason" AS ENUM ('INTENT_NOT_FOUND', 'SNAPSHOT_MISMATCH', 'AMOUNT_MISMATCH', 'INVENTORY_INSUFFICIENT', 'VARIANT_MISSING', 'DESIGN_UNAVAILABLE', 'ARTWORK_UNAVAILABLE', 'ORDER_WRITE_FAILED', 'MANUAL_REVIEW');

-- CreateEnum
CREATE TYPE "PaymentEventOutcome" AS ENUM ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "paymentRecordId" TEXT;

-- AlterTable
ALTER TABLE "PaymentEvent" ADD COLUMN "checkoutIntentId" TEXT,
ADD COLUMN "outcome" "PaymentEventOutcome" NOT NULL DEFAULT 'RECEIVED',
ADD COLUMN "paymentRecordId" TEXT,
ADD COLUMN "providerCreatedAt" TIMESTAMP(3),
ADD COLUMN "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "orderId" DROP NOT NULL,
ALTER COLUMN "processedAt" DROP NOT NULL,
ALTER COLUMN "processedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "CheckoutIntent" (
    "id" TEXT NOT NULL,
    "status" "CheckoutIntentStatus" NOT NULL DEFAULT 'CREATED',
    "source" "CheckoutIntentSource" NOT NULL DEFAULT 'STOREFRONT',
    "snapshotVersion" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "subtotalCents" INTEGER NOT NULL,
    "discountCents" INTEGER NOT NULL DEFAULT 0,
    "shippingCents" INTEGER NOT NULL DEFAULT 0,
    "taxCents" INTEGER NOT NULL DEFAULT 0,
    "totalCents" INTEGER NOT NULL,
    "correlationId" TEXT NOT NULL,
    "idempotencyKeyHash" TEXT NOT NULL,
    "stripeCheckoutSessionId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CheckoutIntent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRecord" (
    "id" TEXT NOT NULL,
    "checkoutIntentId" TEXT NOT NULL,
    "status" "PaymentRecordStatus" NOT NULL DEFAULT 'RECEIVED',
    "stripePaymentIntentId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "amountPaidCents" INTEGER NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "customerName" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL,
    "reviewReason" "PaymentReviewReason",
    "reviewDetails" JSONB,
    "resolutionNote" TEXT,
    "resolvedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CheckoutIntent_correlationId_key" ON "CheckoutIntent"("correlationId");
CREATE UNIQUE INDEX "CheckoutIntent_idempotencyKeyHash_key" ON "CheckoutIntent"("idempotencyKeyHash");
CREATE UNIQUE INDEX "CheckoutIntent_stripeCheckoutSessionId_key" ON "CheckoutIntent"("stripeCheckoutSessionId");
CREATE INDEX "CheckoutIntent_status_expiresAt_idx" ON "CheckoutIntent"("status", "expiresAt");
CREATE INDEX "CheckoutIntent_customerEmail_createdAt_idx" ON "CheckoutIntent"("customerEmail", "createdAt");
CREATE INDEX "CheckoutIntent_createdAt_idx" ON "CheckoutIntent"("createdAt");
CREATE UNIQUE INDEX "PaymentRecord_checkoutIntentId_key" ON "PaymentRecord"("checkoutIntentId");
CREATE UNIQUE INDEX "PaymentRecord_stripePaymentIntentId_key" ON "PaymentRecord"("stripePaymentIntentId");
CREATE INDEX "PaymentRecord_status_createdAt_idx" ON "PaymentRecord"("status", "createdAt");
CREATE INDEX "PaymentRecord_reviewReason_createdAt_idx" ON "PaymentRecord"("reviewReason", "createdAt");
CREATE INDEX "PaymentRecord_paidAt_idx" ON "PaymentRecord"("paidAt");
CREATE UNIQUE INDEX "Order_paymentRecordId_key" ON "Order"("paymentRecordId");
CREATE INDEX "PaymentEvent_checkoutIntentId_receivedAt_idx" ON "PaymentEvent"("checkoutIntentId", "receivedAt");
CREATE INDEX "PaymentEvent_paymentRecordId_receivedAt_idx" ON "PaymentEvent"("paymentRecordId", "receivedAt");

ALTER TABLE "Order" ADD CONSTRAINT "Order_paymentRecordId_fkey" FOREIGN KEY ("paymentRecordId") REFERENCES "PaymentRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentEvent" ADD CONSTRAINT "PaymentEvent_checkoutIntentId_fkey" FOREIGN KEY ("checkoutIntentId") REFERENCES "CheckoutIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentEvent" ADD CONSTRAINT "PaymentEvent_paymentRecordId_fkey" FOREIGN KEY ("paymentRecordId") REFERENCES "PaymentRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentRecord" ADD CONSTRAINT "PaymentRecord_checkoutIntentId_fkey" FOREIGN KEY ("checkoutIntentId") REFERENCES "CheckoutIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
