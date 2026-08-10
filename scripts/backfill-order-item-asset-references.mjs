import "dotenv/config.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { backfillOrderItemAssetReferences } from "../lib/production-artifacts/reference-backfill.ts";
const mode=process.env.ORDER_ITEM_ASSET_REFERENCE_BACKFILL??"dry_run";
if(mode!=="dry_run"&&mode!=="repair")throw new Error("Order item asset reference backfill configuration is unavailable.");
if(mode==="repair"&&(process.env.RUN_DATABASE_TESTS!=="1"||process.env.TEST_DATABASE_URL!==process.env.DATABASE_URL||!/(_|-)(test)$/i.test(new URL(process.env.DATABASE_URL).pathname)))throw new Error("Repair backfill is restricted to an explicitly authorized isolated test database.");
const database=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
try{console.log(JSON.stringify(await backfillOrderItemAssetReferences(database,{mode,batchSize:Number(process.env.ORDER_ITEM_ASSET_REFERENCE_BACKFILL_BATCH_SIZE??100),cursor:process.env.ORDER_ITEM_ASSET_REFERENCE_BACKFILL_CURSOR})));}finally{await database.$disconnect();}
