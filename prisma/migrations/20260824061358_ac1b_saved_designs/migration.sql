-- AlterTable
ALTER TABLE "Design" ADD COLUMN     "savedAt" TIMESTAMP(3),
ADD COLUMN     "title" TEXT;

-- CreateIndex
CREATE INDEX "Design_customerId_savedAt_updatedAt_idx" ON "Design"("customerId", "savedAt", "updatedAt");
