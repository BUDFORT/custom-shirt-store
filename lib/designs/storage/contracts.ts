import "server-only";
export type StoredArtwork={bytes:Buffer;contentType:string};
export interface DesignAssetStorage{write(key:string,value:StoredArtwork):Promise<void>;read(key:string):Promise<StoredArtwork>;move(from:string,to:string):Promise<void>;remove(key:string):Promise<void>;}
