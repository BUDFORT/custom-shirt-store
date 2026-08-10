import "dotenv/config.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { runAssetCleanup } from "../lib/designs/cleanup.ts";
if (process.env.ASSET_CLEANUP === "enabled") throw new Error("Destructive cleanup is not implemented in Phase 3A.");
if (process.env.ASSET_CLEANUP !== "dry_run" && process.env.ASSET_CLEANUP !== "disabled" && process.env.ASSET_CLEANUP !== undefined) throw new Error("Asset cleanup configuration is unavailable.");
if (process.env.ASSET_CLEANUP === "disabled" || process.env.ASSET_CLEANUP === undefined) { console.log(JSON.stringify({ mode: "disabled", workPerformed: false })); process.exit(0); }
const database=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
try { console.log(JSON.stringify(await runAssetCleanup(database,{mode:"dry_run",batchSize:Number(process.env.ASSET_CLEANUP_BATCH_SIZE??25),now:new Date()}))); } finally { await database.$disconnect(); }
