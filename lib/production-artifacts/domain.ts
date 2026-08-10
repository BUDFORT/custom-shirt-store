import { createHash } from "node:crypto";

export type ArtifactState="PENDING"|"COPYING"|"READY"|"RETRYABLE_FAILURE"|"INTEGRITY_FAILURE";
export type ProductionReadiness="READY"|"PENDING"|"BLOCKED";
export type ArtifactFailureCode="SOURCE_MISSING"|"SOURCE_HASH_MISMATCH"|"CONTENT_TYPE_MISMATCH"|"STORAGE_UNAVAILABLE"|"DESTINATION_MISSING"|"DESTINATION_HASH_MISMATCH"|"DATABASE_UPDATE_FAILED";
const ID=/^[A-Za-z0-9_-]{8,100}$/,HASH=/^[a-f0-9]{64}$/;
const extensions:Record<string,string>={"image/png":"png","image/jpeg":"jpg","image/svg+xml":"svg"};
export const sourceLogicalKey=(sourceAssetId:string,sha256:string)=>{if(!ID.test(sourceAssetId)||!HASH.test(sha256))throw new Error("Invalid artifact source identity.");return`source:${sourceAssetId}:${sha256}`;};
export const safeArtifactFileName=(name:string,contentType:string)=>{const ext=extensions[contentType];if(!ext)throw new Error("Unsupported artifact content type.");const base=name.replace(/^.*[\\/]/,"").replace(/\.[^.]*$/,"").replace(/[^A-Za-z0-9_-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,64)||"artwork";return`${base}.${ext}`;};
export function artifactStorageKey(input:{orderId:string;orderItemId:string;artifactId:string;sha256:string;contentType:string}){for(const value of[input.orderId,input.orderItemId,input.artifactId])if(!ID.test(value))throw new Error("Invalid artifact identity.");if(!HASH.test(input.sha256))throw new Error("Invalid artifact checksum.");const ext=extensions[input.contentType];if(!ext)throw new Error("Unsupported artifact content type.");return`orders/${input.orderId}/items/${input.orderItemId}/artifacts/${input.artifactId}/${input.sha256}.${ext}`;}
const transitions:Record<ArtifactState,ReadonlySet<ArtifactState>>={PENDING:new Set(["COPYING","INTEGRITY_FAILURE"]),COPYING:new Set(["READY","RETRYABLE_FAILURE","INTEGRITY_FAILURE"]),READY:new Set(),RETRYABLE_FAILURE:new Set(["COPYING","INTEGRITY_FAILURE"]),INTEGRITY_FAILURE:new Set()};
export const canTransitionArtifact=(from:ArtifactState,to:ArtifactState)=>transitions[from].has(to);
export function deriveProductionReadiness(states:ArtifactState[],requiredCount:number):ProductionReadiness{if(requiredCount===0)return"READY";if(states.includes("INTEGRITY_FAILURE"))return"BLOCKED";return states.length===requiredCount&&states.every((state)=>state==="READY")?"READY":"PENDING";}
export const hashArtifactBytes=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
export const designSnapshotHash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
