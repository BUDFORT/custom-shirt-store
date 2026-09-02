CREATE TYPE "CustomerNotificationType" AS ENUM ('ORDER_CONFIRMED', 'IN_PRODUCTION', 'READY_TO_SHIP', 'SHIPPED', 'COMPLETED', 'CANCELLED');

ALTER TABLE "CustomerNotificationOutbox"
  ALTER COLUMN "type" TYPE "CustomerNotificationType" USING "type"::text::"CustomerNotificationType";

ALTER TABLE "CustomerNotificationOutbox"
  ADD COLUMN "attemptCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "processingAt" TIMESTAMP(3);

ALTER TYPE "CustomerNotificationStatus" ADD VALUE 'PROCESSING';

ALTER TABLE "Order"
  ADD COLUMN "guestAccessTokenDigest" TEXT,
  ADD COLUMN "guestAccessExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Order_guestAccessTokenDigest_key" ON "Order"("guestAccessTokenDigest");
CREATE INDEX "CustomerNotificationOutbox_status_nextAttemptAt_idx" ON "CustomerNotificationOutbox"("status", "nextAttemptAt");
