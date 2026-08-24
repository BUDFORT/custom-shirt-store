-- AlterTable
ALTER TABLE "Design" ADD COLUMN     "designHash" TEXT,
ADD COLUMN     "lockedAt" TIMESTAMP(3),
ADD COLUMN     "ownerKeyHash" TEXT,
ADD COLUMN     "printSchemaVersion" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "designSnapshot" JSONB,
ADD COLUMN     "designVersion" INTEGER;

-- AlterTable
ALTER TABLE "UploadedAsset" ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "ownerKeyHash" TEXT,
ADD COLUMN     "pixelHeight" INTEGER,
ADD COLUMN     "pixelWidth" INTEGER,
ADD COLUMN     "sha256" TEXT,
ADD COLUMN     "verifiedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Design_ownerKeyHash_status_updatedAt_idx" ON "Design"("ownerKeyHash", "status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Design_ownerKeyHash_designHash_key" ON "Design"("ownerKeyHash", "designHash");

-- CreateIndex
CREATE INDEX "UploadedAsset_ownerKeyHash_sha256_idx" ON "UploadedAsset"("ownerKeyHash", "sha256");

-- CreateIndex
CREATE INDEX "UploadedAsset_status_expiresAt_idx" ON "UploadedAsset"("status", "expiresAt");
