-- Add explicit, fail-closed catalog tax classifications and immutable paid-order tax facts.
CREATE TYPE "ProductTaxClass" AS ENUM ('APPAREL', 'PRINTED_STICKER', 'PRINTED_PACKAGING', 'DTF_TRANSFER', 'UNSUPPORTED');

ALTER TABLE "Product"
ADD COLUMN "taxClass" "ProductTaxClass" NOT NULL DEFAULT 'UNSUPPORTED';

ALTER TABLE "Order"
ADD COLUMN "taxPolicyVersion" TEXT,
ADD COLUMN "taxProvider" TEXT,
ADD COLUMN "taxStatus" TEXT,
ADD COLUMN "taxSnapshot" JSONB;
