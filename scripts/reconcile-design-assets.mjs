import "dotenv/config.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { localDesignAssetStorage } from "../lib/designs/storage/local.ts";
import { assetLifecycleConfig } from "../lib/designs/lifecycle-config.ts";
import { createAssetReconciliationService } from "../lib/designs/reconciliation.ts";

const config = assetLifecycleConfig();
if (config.reconciliation === "disabled") throw new Error("Set ASSET_RECONCILIATION to dry_run or repair.");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const batchSize = Number.parseInt(process.env.ASSET_RECONCILIATION_BATCH_SIZE ?? "100", 10);
if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 500) throw new Error("ASSET_RECONCILIATION_BATCH_SIZE must be between 1 and 500.");
const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
if ((process.env.DESIGN_STORAGE_DRIVER ?? "local") !== "local") throw new Error("Configured design storage is unavailable for reconciliation.");
const service = createAssetReconciliationService(database, localDesignAssetStorage(process.env.DESIGN_LOCAL_STORAGE_ROOT ?? ".data/design-assets"), config);
const totals = { scanned: 0, pending: 0, pendingByAge: { unexpired: 0, safetyGrace: 0, expired: 0 }, readyUnreferenced: 0, eligible: 0, estimatedBytesEligible: 0, repairable: 0, repairsPerformed: 0, artifactProtected: 0, blockedByReason: {}, incidentsByReason: {}, storageByCode: {} };
let cursor = process.env.ASSET_RECONCILIATION_CURSOR || undefined;
do {
  const report = await service.reconcileBatch({ cursor, batchSize, now: new Date() });
  for (const key of ["scanned", "pending", "readyUnreferenced", "eligible", "estimatedBytesEligible", "repairable", "repairsPerformed", "artifactProtected"]) totals[key] += report[key];
  for (const key of Object.keys(totals.pendingByAge)) totals.pendingByAge[key] += report.pendingByAge[key];
  for (const field of ["blockedByReason", "incidentsByReason", "storageByCode"]) for (const [key, value] of Object.entries(report[field])) totals[field][key] = (totals[field][key] ?? 0) + value;
  cursor = report.nextCursor ?? undefined;
  console.log(JSON.stringify({ eventName: "asset_reconciliation.batch", mode: config.reconciliation, ...report }));
} while (cursor);
console.log(JSON.stringify({ eventName: "asset_reconciliation.complete", mode: config.reconciliation, ...totals }));
await database.$disconnect();
