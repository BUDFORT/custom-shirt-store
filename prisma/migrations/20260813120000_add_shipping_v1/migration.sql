CREATE TYPE "ProductShippingClass" AS ENUM ('APPAREL', 'UNSUPPORTED');

ALTER TABLE "Product"
ADD COLUMN "shippingClass" "ProductShippingClass" NOT NULL DEFAULT 'UNSUPPORTED';

ALTER TABLE "Order"
ADD COLUMN "shippingPolicyVersion" TEXT,
ADD COLUMN "shippingServiceId" TEXT,
ADD COLUMN "shippingServiceName" TEXT,
ADD COLUMN "merchandiseSubtotalAfterDiscountCents" INTEGER,
ADD COLUMN "shippingDestinationCountryCode" TEXT,
ADD COLUMN "shippingDestinationRegion" TEXT;
