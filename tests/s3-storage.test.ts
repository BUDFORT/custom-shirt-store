import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { s3DesignAssetStorage } from "../lib/designs/storage/s3.ts";
import { StorageIntegrityError } from "../lib/designs/storage/contracts.ts";
import { createProductionArtifactIntegrityManifest } from "../lib/production-artifacts/integrity-manifest.ts";

type Entry = { bytes: Buffer; contentType: string; metadata: Record<string, string> };
class Missing extends Error { $metadata={httpStatusCode:404}; }
class Precondition extends Error { $metadata={httpStatusCode:412}; name="PreconditionFailed"; }
class MemoryS3 {
  readonly objects=new Map<string,Entry>(); unavailable=false;
  async send(command: unknown): Promise<unknown> {
    if(this.unavailable)throw new Error("provider unavailable");
    const input=(command as {input:Record<string,unknown>}).input,key=String(input.Key);
    if(command instanceof PutObjectCommand){if(input.IfNoneMatch==="*"&&this.objects.has(key))throw new Precondition();const body=Buffer.from(input.Body as Uint8Array);this.objects.set(key,{bytes:body,contentType:String(input.ContentType),metadata:(input.Metadata??{}) as Record<string,string>});return{};}
    if(command instanceof GetObjectCommand){const item=this.objects.get(key);if(!item)throw new Missing();return{Body:{transformToByteArray:async()=>new Uint8Array(item.bytes)},ContentType:item.contentType,ContentLength:item.bytes.length,Metadata:item.metadata};}
    if(command instanceof HeadObjectCommand){const item=this.objects.get(key);if(!item)throw new Missing();return{ContentType:item.contentType,ContentLength:item.bytes.length,Metadata:item.metadata};}
    if(command instanceof DeleteObjectCommand){this.objects.delete(key);return{};}
    if(command instanceof CopyObjectCommand){const source=decodeURIComponent(String(input.CopySource).split("/").slice(1).join("/")),item=this.objects.get(source);if(!item)throw new Missing();this.objects.set(key,{bytes:Buffer.from(item.bytes),contentType:item.contentType,metadata:{...item.metadata}});return{};}
    throw new Error("unexpected command");
  }
}
const sourceKey=`ready/${"a".repeat(64)}/source-artwork-1234.png`;
const artifactKey=`orders/order-1234/items/item-1234/artifacts/artifact-1234/${"b".repeat(64)}.png`;
const fixture=()=>{const sender=new MemoryS3(),storage=s3DesignAssetStorage({endpoint:"https://account.r2.cloudflarestorage.com",region:"auto",bucket:"threadform-private",prefix:"isolated/test",accessKeyId:"test-access",secretAccessKey:"test-secret"},sender as never);return{sender,storage};};
const sha=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");

test("private S3-compatible adapter round trips source and ProductionArtifact bytes with trusted metadata",async()=>{const{storage}=fixture(),png=Buffer.from([137,80,78,71,13,10,26,10]),svg=Buffer.from('<svg viewBox="0 0 1 1"/>');await storage.writeOnce(sourceKey,{bytes:png,contentType:"image/png"},{sha256:sha(png)});await storage.writeOnce(artifactKey,{bytes:svg,contentType:"image/svg+xml"},{sha256:sha(svg)});assert.deepEqual(await storage.read(sourceKey),{bytes:png,contentType:"image/png"});assert.equal((await storage.inspectDeletionTarget(artifactKey)).state,"PRESENT");});

test("writeOnce is idempotent and blocks mismatched overwrite",async()=>{const{storage}=fixture(),bytes=Buffer.from("same");assert.equal(await storage.writeOnce(sourceKey,{bytes,contentType:"image/png"},{sha256:sha(bytes)}),"created");assert.equal(await storage.writeOnce(sourceKey,{bytes,contentType:"image/png"},{sha256:sha(bytes)}),"exists");const different=Buffer.from("different");await assert.rejects(()=>storage.writeOnce(sourceKey,{bytes:different,contentType:"image/png"},{sha256:sha(different)}),StorageIntegrityError);});

test("verified delete requires exact identity and proves atomic absence",async()=>{const{storage}=fixture(),bytes=Buffer.from("delete-me"),checksum=sha(bytes);await storage.writeOnce(sourceKey,{bytes,contentType:"image/png"},{sha256:checksum});const expected={sha256:checksum,contentType:"image/png",byteSize:bytes.length,components:["payload","type","sha256"] as const};assert.equal((await storage.deleteVerified(sourceKey,expected)).outcome,"REMOVED");assert.equal((await storage.deleteVerified(sourceKey,expected)).outcome,"ALREADY_ABSENT");});

test("move preserves atomic object metadata and verified deletion rejects another object's identity",async()=>{const{storage}=fixture(),bytes=Buffer.from("move-me"),checksum=sha(bytes),destination=`ready/${"c".repeat(64)}/moved-artwork-1234.png`;await storage.writeOnce(sourceKey,{bytes,contentType:"image/png"},{sha256:checksum});await storage.move(sourceKey,destination);assert.equal(await storage.head(sourceKey),null);assert.deepEqual(await storage.read(destination),{bytes,contentType:"image/png"});assert.equal((await storage.deleteVerified(destination,{sha256:"0".repeat(64),contentType:"image/png",byteSize:bytes.length,components:["payload","type","sha256"]})).outcome,"IDENTITY_MISMATCH");});

test("provider failures are unavailable and never treated as absence",async()=>{const{storage,sender}=fixture();sender.unavailable=true;assert.deepEqual(await storage.inspectDeletionTarget(sourceKey),{state:"UNAVAILABLE",code:"STORAGE_UNAVAILABLE"});await assert.rejects(()=>storage.read(sourceKey),/unavailable/);});

test("isolated backup and restore preserves exact source and paid artifact checksums",async()=>{const primary=fixture(),backup=fixture(),source=Buffer.from("sanitized-source-artwork"),artifact=Buffer.from("paid-order-source-copy");for(const[key,bytes,type]of[[sourceKey,source,"image/png"],[artifactKey,artifact,"image/jpeg"]]as const)await primary.storage.writeOnce(key,{bytes,contentType:type},{sha256:sha(bytes)});for(const[key,bytes,type]of[[sourceKey,source,"image/png"],[artifactKey,artifact,"image/jpeg"]]as const){const value=await primary.storage.read(key);await backup.storage.writeOnce(key,value,{sha256:sha(bytes)});await primary.storage.remove(key);const restored=await backup.storage.read(key);await primary.storage.writeOnce(key,restored,{sha256:sha(bytes)});assert.deepEqual(await primary.storage.read(key),{bytes,contentType:type});}});

test("production artifact manifest verifies private bytes without exposing a storage key",async()=>{const{storage}=fixture(),bytes=Buffer.from("artifact-manifest");await storage.writeOnce(artifactKey,{bytes,contentType:"image/png"},{sha256:sha(bytes)});const database={productionArtifact:{findMany:async()=>[{id:"artifact-1",storageKey:artifactKey,sha256:sha(bytes),byteSize:bytes.length,contentType:"image/png",status:"READY"}]}};const manifest=await createProductionArtifactIntegrityManifest(database as never,storage,"order-1");assert.deepEqual(manifest,[{artifactId:"artifact-1",status:"READY",expectedSha256:sha(bytes),actualSha256:sha(bytes),expectedByteSize:bytes.length,actualByteSize:bytes.length,expectedContentType:"image/png",actualContentType:"image/png",artifactStatus:"READY"}]);assert.equal(JSON.stringify(manifest).includes(artifactKey),false);});

test("production artifact manifest reports an absent object without exposing a storage key",async()=>{const{storage}=fixture(),bytes=Buffer.from("missing-artifact"),database={productionArtifact:{findMany:async()=>[{id:"artifact-1",storageKey:artifactKey,sha256:sha(bytes),byteSize:bytes.length,contentType:"image/png",status:"READY"}]}};const manifest=await createProductionArtifactIntegrityManifest(database as never,storage,"order-1");assert.equal(manifest[0]?.status,"MISSING");assert.equal(JSON.stringify(manifest).includes(artifactKey),false);});
