import "dotenv/config.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { dryRunDesignAssetBackfill } from "../lib/designs/asset-lifecycle.ts";

if (process.env.ASSET_RECONCILIATION !== "dry_run") throw new Error('Set ASSET_RECONCILIATION="dry_run" to run read-only verification.');
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const batchSize = Number.parseInt(process.env.ASSET_BACKFILL_BATCH_SIZE ?? "100", 10);
if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 500) throw new Error("ASSET_BACKFILL_BATCH_SIZE must be between 1 and 500.");
let cursor;
const totals = { scanned: 0, consistent: 0, inconsistent: 0, malformed: 0, expectedRelationships: 0, existingRelationships: 0, proposedRelationships: 0, duplicateLayerReferences: 0, missingAssetReferences: 0, ownershipMismatches: 0, nonReadyAssets: 0 };
do {
  const report = await dryRunDesignAssetBackfill(prisma, { cursor, batchSize });
  for (const key of Object.keys(totals)) totals[key] += report[key];
  for (const design of report.designs.filter((item) => item.outcome !== "CONSISTENT")) console.log(JSON.stringify({ eventName: "design_asset.consistency", ...design }));
  cursor = report.nextCursor ?? undefined;
} while (cursor);
console.log(JSON.stringify({ eventName: "design_asset.dry_run_complete", ...totals }));
await prisma.$disconnect();
