CREATE TYPE "ProductPurchaseMode" AS ENUM ('READY_TO_SHIP', 'CUSTOMIZE');
ALTER TABLE "Product" ADD COLUMN "purchaseMode" "ProductPurchaseMode" NOT NULL DEFAULT 'READY_TO_SHIP';
