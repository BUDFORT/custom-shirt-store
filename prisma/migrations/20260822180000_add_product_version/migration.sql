-- Add optimistic concurrency versioning to Product.
ALTER TABLE "Product" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
