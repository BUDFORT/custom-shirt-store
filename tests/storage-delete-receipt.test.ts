import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { localDesignAssetStorage } from "../lib/designs/storage/local.ts";
import { FaultInjectingDesignAssetStorage, type DeleteFault } from "./helpers/fault-injecting-storage.ts";

const key=`ready/${"a".repeat(64)}/${"b".repeat(16)}.png`,bytes=Buffer.from("delete-receipt"),expected={sha256:createHash("sha256").update(bytes).digest("hex"),contentType:"image/png",byteSize:bytes.length,components:["payload","type","sha256"] as const};
async function fixture(fault:DeleteFault="success"){const root=await mkdtemp(path.join(tmpdir(),"threadform-delete-")),storage=localDesignAssetStorage(root);await storage.writeOnce(key,{bytes,contentType:"image/png"},{sha256:expected.sha256});return{root,storage:new FaultInjectingDesignAssetStorage(storage,root,fault)};}
test("verified deletion distinguishes complete absence, partial state, changed identity, and retryable provider results",async()=>{for(const [fault,outcome] of [["success","REMOVED"],["absent","ALREADY_ABSENT"],["payload_only","PARTIAL"],["sidecar_only","PARTIAL"],["identity_changed","IDENTITY_MISMATCH"],["before","UNAVAILABLE"],["post_unavailable","UNAVAILABLE"]] as const){const value=await fixture(fault);try{assert.equal((await value.storage.deleteVerified(key,expected)).outcome,outcome);if(outcome==="REMOVED"||outcome==="ALREADY_ABSENT")assert.equal((await value.storage.inspection(key)).state,"ABSENT");if(outcome==="PARTIAL")assert.equal((await value.storage.inspection(key)).state,"PARTIAL");}finally{await rm(value.root,{recursive:true,force:true});}}});
test("transient delete failure retries deterministically and complete absence remains idempotent",async()=>{const value=await fixture("transient_then_success");try{assert.equal((await value.storage.deleteVerified(key,expected)).outcome,"UNAVAILABLE");assert.equal((await value.storage.deleteVerified(key,expected)).outcome,"REMOVED");assert.equal((await value.storage.deleteVerified(key,expected)).outcome,"ALREADY_ABSENT");}finally{await rm(value.root,{recursive:true,force:true});}});
