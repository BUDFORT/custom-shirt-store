import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { isolatedTestDatabaseUrl, createTestPrisma } from "./helpers/test-database.ts";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { canonicalDesign } from "../lib/designs/canonical.ts";
import { assetIdsFromConfiguration } from "../lib/designs/asset-membership.ts";
import { dryRunDesignAssetBackfill, guardedDesignAssetBackfill } from "../lib/designs/asset-lifecycle.ts";

let testUrl:string|null=null;try{testUrl=isolatedTestDatabaseUrl();}catch(error){if(process.env.RUN_DATABASE_TESTS==="1")throw error;}
const owner="b".repeat(64),sha=(value:string)=>createHash("sha256").update(value).digest("hex");
const config=(...assetIds:string[])=>canonicalDesign({front:{layers:assetIds.map((assetId,index)=>({assetId,x:10+index*25,y:10,width:20,height:20}))},back:{layers:[]}});

test("guarded historical DesignAsset backfill validates, repairs, and converges on isolated PostgreSQL fixtures",{skip:!testUrl},async()=>{
  const database=createTestPrisma(testUrl!) as PrismaClient;const token=`hist_${Date.now()}_${Math.random().toString(16).slice(2)}`;const ids={assets:[] as string[],designs:[] as string[]};const before=process.env.ASSET_RECONCILIATION;
  try{
    const variant=await database.productVariant.findFirstOrThrow({where:{status:"ACTIVE",product:{status:"ACTIVE"}},select:{id:true,productId:true}});
    const asset=async(name:string,options:{ownerKeyHash?:string;status?:"READY"|"PENDING"}={})=>{const row=await database.uploadedAsset.create({data:{storageKey:`quarantine/${owner}/${token}_${name}.png`,fileName:`${name}.png`,contentType:"image/png",byteSize:10,status:options.status??"READY",ownerKeyHash:options.ownerKeyHash??owner,sha256:sha(name)} ,select:{id:true}});ids.assets.push(row.id);return row.id;};
    const a=await asset("a"),b=await asset("b"),foreign=await asset("foreign",{ownerKeyHash:"c".repeat(64)}),pending=await asset("pending",{status:"PENDING"});
    const design=async(value:unknown)=>{const row=await database.design.create({data:{productId:variant.productId,productVariantId:variant.id,configuration:value as never,ownerKeyHash:owner,designHash:sha(`${token}:${ids.designs.length}`)},select:{id:true}});ids.designs.push(row.id);return row.id;};
    const one=await design(config(a));const duplicates=await design(config(a,a));const multiple=await design(config(a));const many=await design(config(a,b));await design(config("missing-asset-id"));await design(config(foreign));await design(config(pending));await design({broken:true});const partial=await design(config(b));await database.designAsset.create({data:{designId:partial,assetId:b}});const complete=await design(config(a));await database.designAsset.create({data:{designId:complete,assetId:a}});
    process.env.ASSET_RECONCILIATION="dry_run";const dry=await dryRunDesignAssetBackfill(database,{batchSize:100});assert.equal(dry.scanned,10);assert.equal(dry.proposedRelationships,8);assert.equal(dry.duplicateLayerReferences,1);assert.equal(dry.missingAssetReferences,1);assert.equal(dry.ownershipMismatches,1);assert.equal(dry.nonReadyAssets,1);assert.equal(dry.malformed,1);
    process.env.ASSET_RECONCILIATION="repair";const first=await guardedDesignAssetBackfill(database,{batchSize:100});assert.equal(first.membershipsCreated,5);const second=await guardedDesignAssetBackfill(database,{batchSize:100});assert.equal(second.membershipsCreated,0);for(const designId of [one,duplicates,multiple,many,partial,complete]){const row=await database.design.findUniqueOrThrow({where:{id:designId},select:{configuration:true,assetMemberships:{select:{assetId:true}}}});const expected=new Set(assetIdsFromConfiguration(row.configuration).assetIds);assert.deepEqual(new Set(row.assetMemberships.map((item)=>item.assetId)),expected);}
  }finally{if(before===undefined)delete process.env.ASSET_RECONCILIATION;else process.env.ASSET_RECONCILIATION=before;if(ids.designs.length)await database.designAsset.deleteMany({where:{designId:{in:ids.designs}}});if(ids.designs.length)await database.design.deleteMany({where:{id:{in:ids.designs}}});if(ids.assets.length)await database.uploadedAsset.deleteMany({where:{id:{in:ids.assets}}});await database.$disconnect();}
});
