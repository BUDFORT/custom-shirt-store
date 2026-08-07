-- CreateEnum
CREATE TYPE "ProductionArtifactKind" AS ENUM ('SOURCE_COPY', 'PRINT_READY');

-- CreateEnum
CREATE TYPE "ProductionArtifactStatus" AS ENUM ('PENDING', 'COPYING', 'READY', 'RETRYABLE_FAILURE', 'INTEGRITY_FAILURE');

-- CreateEnum
CREATE TYPE "ProductionArtifactRetention" AS ENUM ('PAID_ORDER', 'LEGAL_HOLD');

-- CreateTable
CREATE TABLE "ProductionArtifact" (
    "id" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "kind" "ProductionArtifactKind" NOT NULL,
    "logicalKey" TEXT NOT NULL,
    "printAreaKey" TEXT,
    "sourceAssetId" TEXT,
    "sourceDesignId" TEXT,
    "sourceDesignVersion" INTEGER,
    "designSnapshotHash" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" INTEGER,
    "sha256" TEXT NOT NULL,
    "widthPixels" INTEGER,
    "heightPixels" INTEGER,
    "rendererVersion" TEXT,
    "templateVersion" TEXT,
    "status" "ProductionArtifactStatus" NOT NULL DEFAULT 'PENDING',
    "retention" "ProductionArtifactRetention" NOT NULL DEFAULT 'PAID_ORDER',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastFailureCode" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProductionArtifact_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProductionArtifact_storageKey_key" ON "ProductionArtifact"("storageKey");
CREATE INDEX "ProductionArtifact_orderItemId_status_idx" ON "ProductionArtifact"("orderItemId", "status");
CREATE INDEX "ProductionArtifact_status_updatedAt_idx" ON "ProductionArtifact"("status", "updatedAt");
CREATE INDEX "ProductionArtifact_sourceAssetId_idx" ON "ProductionArtifact"("sourceAssetId");
CREATE INDEX "ProductionArtifact_sha256_idx" ON "ProductionArtifact"("sha256");
CREATE UNIQUE INDEX "ProductionArtifact_orderItemId_kind_logicalKey_key" ON "ProductionArtifact"("orderItemId", "kind", "logicalKey");
ALTER TABLE "ProductionArtifact" ADD CONSTRAINT "ProductionArtifact_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
