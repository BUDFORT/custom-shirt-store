ALTER TYPE "AssetCleanupRunMode" ADD VALUE 'ENABLED';

ALTER TYPE "AssetLifecycleEventType" ADD VALUE 'DELETE_STARTED';
ALTER TYPE "AssetLifecycleEventType" ADD VALUE 'DELETE_VERIFIED';
ALTER TYPE "AssetLifecycleEventType" ADD VALUE 'DELETE_FAILED';
ALTER TYPE "AssetLifecycleEventType" ADD VALUE 'DELETE_RECOVERED';
ALTER TYPE "AssetLifecycleEventType" ADD VALUE 'OPERATOR_REVIEW_REQUIRED';

ALTER TABLE "AssetCleanupRun" ADD COLUMN "deleted" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "failed" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "UploadedAsset" ADD COLUMN "deleteAttemptCount" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "deleteFailureCode" TEXT, ADD COLUMN "deleteFirstFailedAt" TIMESTAMP(3), ADD COLUMN "deleteLastFailedAt" TIMESTAMP(3), ADD COLUMN "deleteNextRetryAt" TIMESTAMP(3), ADD COLUMN "deletionStartedAt" TIMESTAMP(3);

CREATE TABLE "OrderItemAssetReference" (
  "id" TEXT NOT NULL,
  "orderItemId" TEXT NOT NULL,
  "sourceAssetId" TEXT NOT NULL,
  "sha256" TEXT NOT NULL,
  "sourceDesignId" TEXT NOT NULL,
  "sourceDesignVersion" INTEGER NOT NULL,
  "designSnapshotHash" TEXT NOT NULL,
  "logicalKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrderItemAssetReference_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OrderItemAssetReference_sourceAssetId_sha256_idx" ON "OrderItemAssetReference"("sourceAssetId", "sha256");
CREATE INDEX "OrderItemAssetReference_orderItemId_logicalKey_idx" ON "OrderItemAssetReference"("orderItemId", "logicalKey");
CREATE UNIQUE INDEX "OrderItemAssetReference_orderItemId_sourceAssetId_sha256_key" ON "OrderItemAssetReference"("orderItemId", "sourceAssetId", "sha256");
CREATE INDEX "UploadedAsset_cleanupState_deleteNextRetryAt_idx" ON "UploadedAsset"("cleanupState", "deleteNextRetryAt");

ALTER TABLE "OrderItemAssetReference" ADD CONSTRAINT "OrderItemAssetReference_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
