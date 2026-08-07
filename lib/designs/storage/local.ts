import "server-only";
import { createHash } from "node:crypto";
import { mkdir,readFile,rename,rm,stat,writeFile } from "node:fs/promises";
import path from "node:path";
import type { DesignAssetStorage,StoredArtwork } from "./contracts.ts";
import { StorageIntegrityError } from "./contracts.ts";
import { DesignError } from "../errors.ts";

const KEY=/^(?:(?:quarantine|ready)\/[a-f0-9]{64}\/[A-Za-z0-9_-]{16,80}\.(?:png|jpg|svg)|orders\/[A-Za-z0-9_-]{8,100}\/items\/[A-Za-z0-9_-]{8,100}\/artifacts\/[A-Za-z0-9_-]{8,100}\/[a-f0-9]{64}\.(?:png|jpg|svg))$/;
const digest=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
export function localDesignAssetStorage(rootInput:string):DesignAssetStorage{
  if(process.env.NODE_ENV==="production")throw new DesignError("STORAGE_UNAVAILABLE","Custom design storage is unavailable.",503);
  const root=path.resolve(rootInput),target=(key:string)=>{if(!KEY.test(key))throw new DesignError("INVALID_REQUEST","The artwork reference is invalid.",400);const value=path.resolve(root,key);if(!value.startsWith(`${root}${path.sep}`))throw new DesignError("INVALID_REQUEST","The artwork reference is invalid.",400);return value;};
  async function read(key:string):Promise<StoredArtwork>{const file=target(key);try{return{bytes:await readFile(file),contentType:(await readFile(`${file}.type`,"utf8")).trim()};}catch{throw new DesignError("ASSET_UNAVAILABLE","Artwork is unavailable.",404);}}
  return{
    async write(key,value){const file=target(key);await mkdir(path.dirname(file),{recursive:true});await writeFile(file,value.bytes,{flag:"wx"});await writeFile(`${file}.type`,value.contentType,{flag:"wx"});},
    async writeOnce(key,value,metadata){const file=target(key);await mkdir(path.dirname(file),{recursive:true});try{await writeFile(file,value.bytes,{flag:"wx"});try{await writeFile(`${file}.type`,value.contentType,{flag:"wx"});await writeFile(`${file}.sha256`,metadata.sha256,{flag:"wx"});}catch(error){await Promise.all([rm(file,{force:true}),rm(`${file}.type`,{force:true}),rm(`${file}.sha256`,{force:true})]);throw error;}return"created";}catch(error){if((error as NodeJS.ErrnoException).code!=="EEXIST")throw error;const existing=await read(key),hash=digest(existing.bytes);if(existing.contentType!==value.contentType||existing.bytes.length!==value.bytes.length||hash!==metadata.sha256)throw new StorageIntegrityError();return"exists";}},
    async head(key){const file=target(key);try{const[info,contentType]=await Promise.all([stat(file),readFile(`${file}.type`,"utf8")]);let sha256:string|undefined;try{sha256=(await readFile(`${file}.sha256`,"utf8")).trim();}catch{}return{contentType:contentType.trim(),byteSize:info.size,...(sha256?{sha256}:{})};}catch(error){if((error as NodeJS.ErrnoException).code==="ENOENT")return null;throw error;}},
    read,
    async move(from,to){const source=target(from),destination=target(to);await mkdir(path.dirname(destination),{recursive:true});await rename(source,destination);await rename(`${source}.type`,`${destination}.type`);},
    async remove(key){const file=target(key);await Promise.all([rm(file,{force:true}),rm(`${file}.type`,{force:true}),rm(`${file}.sha256`,{force:true})]);},
  };
}
