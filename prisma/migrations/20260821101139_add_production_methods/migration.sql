-- CreateTable
CREATE TABLE "ProductionMethod" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductProductionMethod" (
    "productId" TEXT NOT NULL,
    "productionMethodId" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductProductionMethod_pkey" PRIMARY KEY ("productId","productionMethodId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductionMethod_code_key" ON "ProductionMethod"("code");

-- CreateIndex
CREATE INDEX "ProductionMethod_active_name_idx" ON "ProductionMethod"("active", "name");

-- CreateIndex
CREATE INDEX "ProductProductionMethod_productionMethodId_isDefault_idx" ON "ProductProductionMethod"("productionMethodId", "isDefault");

-- AddForeignKey
ALTER TABLE "ProductProductionMethod" ADD CONSTRAINT "ProductProductionMethod_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductProductionMethod" ADD CONSTRAINT "ProductProductionMethod_productionMethodId_fkey" FOREIGN KEY ("productionMethodId") REFERENCES "ProductionMethod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
