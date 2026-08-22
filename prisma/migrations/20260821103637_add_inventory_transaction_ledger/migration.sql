-- CreateEnum
CREATE TYPE "InventoryTransactionType" AS ENUM ('INITIAL_BALANCE', 'RECEIPT', 'SALE', 'ADJUSTMENT', 'RETURN', 'DAMAGE', 'CORRECTION');

-- CreateEnum
CREATE TYPE "InventoryTransactionSourceType" AS ENUM ('SYSTEM', 'ORDER_ITEM', 'PURCHASE_RECEIPT', 'ADMIN_ADJUSTMENT', 'RETURN', 'CORRECTION');

-- CreateTable
CREATE TABLE "InventoryTransaction" (
    "id" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "type" "InventoryTransactionType" NOT NULL,
    "quantityDelta" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "sourceType" "InventoryTransactionSourceType" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "reason" TEXT,
    "actorSubject" TEXT,
    "correlationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InventoryTransaction_productVariantId_createdAt_id_idx" ON "InventoryTransaction"("productVariantId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "InventoryTransaction_sourceType_sourceId_idx" ON "InventoryTransaction"("sourceType", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryTransaction_productVariantId_type_sourceType_sourc_key" ON "InventoryTransaction"("productVariantId", "type", "sourceType", "sourceId");

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Establish the opening balance without changing Inventory.quantity.
INSERT INTO "InventoryTransaction" ("id", "productVariantId", "type", "quantityDelta", "balanceAfter", "sourceType", "sourceId", "reason", "createdAt")
SELECT 'inventory-initial-' || "id", "productVariantId", 'INITIAL_BALANCE', "quantity", "quantity", 'SYSTEM', "id", 'Opening balance at ledger migration', "createdAt"
FROM "Inventory";
