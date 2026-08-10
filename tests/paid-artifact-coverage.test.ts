import test from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { evaluatePaidArtifactCoverage } from "../lib/designs/paid-artifact-coverage.ts";

const reference={sourceAssetId:"asset_123",sha256:"a".repeat(64),sourceDesignId:"design_123",sourceDesignVersion:1,designSnapshotHash:"snapshot",logicalKey:`source:asset_123:${"a".repeat(64)}`};
function database(artifacts:unknown[]){return{orderItemAssetReference:{findMany:async()=>[{...reference,orderItem:{productionArtifacts:artifacts}}]}} as unknown as PrismaClient;}
const artifact=(overrides:Record<string,unknown>={})=>({...reference,status:"READY",...overrides});
test("paid coverage requires one exact READY source copy per normalized order-item reference",async()=>{assert.deepEqual(await evaluatePaidArtifactCoverage(database([artifact()] ),reference.sourceAssetId),{outcome:"COVERED",reason:"PAID_ARTIFACT_COVERED"});assert.equal((await evaluatePaidArtifactCoverage(database([artifact({status:"PENDING"})]),reference.sourceAssetId)).outcome,"NOT_COVERED");assert.equal((await evaluatePaidArtifactCoverage(database([artifact({status:"INTEGRITY_FAILURE"})]),reference.sourceAssetId)).outcome,"INCIDENT");assert.equal((await evaluatePaidArtifactCoverage(database([artifact({sha256:"b".repeat(64)})]),reference.sourceAssetId)).outcome,"INCIDENT");assert.equal((await evaluatePaidArtifactCoverage(database([]),reference.sourceAssetId)).outcome,"NOT_COVERED");});
test("each reference is evaluated independently across items and orders",async()=>{const db={orderItemAssetReference:{findMany:async()=>[{...reference,orderItem:{productionArtifacts:[artifact()]}},{...reference,orderItem:{productionArtifacts:[]}}]}} as unknown as PrismaClient;assert.equal((await evaluatePaidArtifactCoverage(db,reference.sourceAssetId)).outcome,"NOT_COVERED");});
