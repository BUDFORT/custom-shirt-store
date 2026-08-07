import "server-only";
export type StoredArtwork={bytes:Buffer;contentType:string};
export type StoredArtworkHead={contentType:string;byteSize:number;sha256?:string};
export class StorageIntegrityError extends Error{constructor(){super("Stored artwork does not match the expected artifact.");this.name="StorageIntegrityError";}}
export interface DesignAssetStorage{write(key:string,value:StoredArtwork):Promise<void>;writeOnce(key:string,value:StoredArtwork,metadata:{sha256:string}):Promise<"created"|"exists">;head(key:string):Promise<StoredArtworkHead|null>;read(key:string):Promise<StoredArtwork>;move(from:string,to:string):Promise<void>;remove(key:string):Promise<void>;}
