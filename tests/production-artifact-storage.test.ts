import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { localDesignAssetStorage } from "../lib/designs/storage/local.ts";
import { StorageIntegrityError } from "../lib/designs/storage/contracts.ts";

test("local writeOnce and head obey the immutable storage contract",async()=>{const root=await mkdtemp(path.join(tmpdir(),"threadform-artifacts-")),storage=localDesignAssetStorage(root),bytes=Buffer.from("exact sanitized artwork"),sha256=createHash("sha256").update(bytes).digest("hex"),key=`orders/order_123/items/item_1234/artifacts/artifact_123/${sha256}.png`;try{assert.equal(await storage.head(key),null);assert.equal(await storage.writeOnce(key,{bytes,contentType:"image/png"},{sha256}),"created");assert.deepEqual(await storage.head(key),{contentType:"image/png",byteSize:bytes.length,sha256});assert.equal(await storage.writeOnce(key,{bytes,contentType:"image/png"},{sha256}),"exists");await assert.rejects(()=>storage.writeOnce(key,{bytes:Buffer.from("different"),contentType:"image/png"},{sha256}),StorageIntegrityError);}finally{await rm(root,{recursive:true,force:true});}});
