CREATE TABLE "OrderShipment" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "carrier" TEXT NOT NULL,
  "trackingNumber" TEXT NOT NULL,
  "trackingUrl" TEXT,
  "shippedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "OrderShipment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OrderShipment_carrier_trackingNumber_key" ON "OrderShipment"("carrier", "trackingNumber");
CREATE INDEX "OrderShipment_orderId_shippedAt_idx" ON "OrderShipment"("orderId", "shippedAt");

ALTER TABLE "OrderShipment" ADD CONSTRAINT "OrderShipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
