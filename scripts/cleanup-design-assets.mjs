import "dotenv/config.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { runAssetCleanup } from "../lib/designs/cleanup.ts";
import { assetCleanupExecutionStatus, assetLifecycleConfig } from "../lib/designs/lifecycle-config.ts";
const config = assetLifecycleConfig();
if (config.cleanup !== "dry_run") { console.log(JSON.stringify({ mode: config.cleanup, workPerformed: false, ...assetCleanupExecutionStatus(config) })); process.exit(0); }
const database=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
try { console.log(JSON.stringify(await runAssetCleanup(database,{mode:"dry_run",batchSize:Number(process.env.ASSET_CLEANUP_BATCH_SIZE??25),now:new Date()}))); } finally { await database.$disconnect(); }
