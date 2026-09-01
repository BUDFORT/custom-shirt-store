CREATE TYPE "CustomerNotificationStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

CREATE TABLE "CustomerNotificationOutbox" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "type" "FulfillmentStatus" NOT NULL,
  "orderVersion" INTEGER NOT NULL,
  "recipientEmail" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "CustomerNotificationStatus" NOT NULL DEFAULT 'PENDING',
  "sentAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerNotificationOutbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerNotificationOutbox_orderId_type_orderVersion_key" ON "CustomerNotificationOutbox"("orderId", "type", "orderVersion");
CREATE INDEX "CustomerNotificationOutbox_status_createdAt_idx" ON "CustomerNotificationOutbox"("status", "createdAt");
CREATE INDEX "CustomerNotificationOutbox_recipientEmail_createdAt_idx" ON "CustomerNotificationOutbox"("recipientEmail", "createdAt");
ALTER TABLE "CustomerNotificationOutbox" ADD CONSTRAINT "CustomerNotificationOutbox_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
