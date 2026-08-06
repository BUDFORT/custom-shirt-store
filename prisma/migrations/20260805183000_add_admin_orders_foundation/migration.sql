-- Additive admin-orders foundation. Existing payment fields and semantics are unchanged.
CREATE TYPE "FulfillmentStatus" AS ENUM ('UNFULFILLED', 'IN_PRODUCTION', 'READY_TO_SHIP', 'SHIPPED', 'COMPLETED', 'CANCELLED');

CREATE TYPE "AdminRole" AS ENUM ('ADMIN');

ALTER TABLE "Order"
  ADD COLUMN "fulfillmentStatus" "FulfillmentStatus" NOT NULL DEFAULT 'UNFULFILLED',
  ADD COLUMN "fulfillmentUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "AdminSession" (
  "id" TEXT NOT NULL,
  "tokenDigest" TEXT NOT NULL,
  "adminSubject" TEXT NOT NULL,
  "role" "AdminRole" NOT NULL DEFAULT 'ADMIN',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrderFulfillmentEvent" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "fromStatus" "FulfillmentStatus" NOT NULL,
  "toStatus" "FulfillmentStatus" NOT NULL,
  "actorSubject" TEXT NOT NULL,
  "orderVersion" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrderFulfillmentEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdminSession_tokenDigest_key" ON "AdminSession"("tokenDigest");
CREATE INDEX "AdminSession_adminSubject_expiresAt_idx" ON "AdminSession"("adminSubject", "expiresAt");
CREATE INDEX "AdminSession_expiresAt_revokedAt_idx" ON "AdminSession"("expiresAt", "revokedAt");
CREATE INDEX "Order_fulfillmentStatus_createdAt_idx" ON "Order"("fulfillmentStatus", "createdAt");
CREATE INDEX "OrderFulfillmentEvent_orderId_createdAt_idx" ON "OrderFulfillmentEvent"("orderId", "createdAt");
CREATE INDEX "OrderFulfillmentEvent_actorSubject_createdAt_idx" ON "OrderFulfillmentEvent"("actorSubject", "createdAt");

ALTER TABLE "OrderFulfillmentEvent"
  ADD CONSTRAINT "OrderFulfillmentEvent_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
