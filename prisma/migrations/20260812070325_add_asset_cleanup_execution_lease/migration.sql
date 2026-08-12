-- AlterTable
ALTER TABLE "AssetCleanupRun" ADD COLUMN     "freshDryRunId" TEXT,
ADD COLUMN     "leaseTokenHash" TEXT,
ADD COLUMN     "operatorLabel" TEXT,
ADD COLUMN     "preflightSummary" JSONB;

-- CreateTable
CREATE TABLE "AssetCleanupExecutionLease" (
    "key" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "holderRunId" TEXT NOT NULL,
    "acquiredAt" TIMESTAMP(3) NOT NULL,
    "renewedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssetCleanupExecutionLease_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "AssetCleanupExecutionLease_expiresAt_idx" ON "AssetCleanupExecutionLease"("expiresAt");
