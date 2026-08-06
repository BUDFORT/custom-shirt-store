import type { DesignState } from "./types.ts";
import { restoreDesignState } from "./state.ts";

const DB_NAME="threadform-customizer";const STORE_NAME="artwork-assets";
export const designStorageKey=(handle:string,color:string,size:string)=>`threadform.customizer.v1.${encodeURIComponent(handle)}.${encodeURIComponent(color)}.${encodeURIComponent(size)}`;
export function loadStoredDesign(key:string,expected:{productHandle:string;selectedColor:string;selectedSize:string}){try{return restoreDesignState(window.localStorage.getItem(key),expected);}catch{return null;}}
export function saveStoredDesign(key:string,state:DesignState){try{window.localStorage.setItem(key,JSON.stringify(state));return true;}catch{return false;}}
function database():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const request=indexedDB.open(DB_NAME,1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE_NAME))request.result.createObjectStore(STORE_NAME);};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
export async function saveArtworkAsset(assetId:string,file:Blob){const db=await database();try{await new Promise<void>((resolve,reject)=>{const transaction=db.transaction(STORE_NAME,"readwrite");transaction.objectStore(STORE_NAME).put(file,assetId);transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error);});}finally{db.close();}}
export async function loadArtworkAsset(assetId:string){const db=await database();try{return await new Promise<Blob|null>((resolve,reject)=>{const request=db.transaction(STORE_NAME,"readonly").objectStore(STORE_NAME).get(assetId);request.onsuccess=()=>resolve(request.result instanceof Blob?request.result:null);request.onerror=()=>reject(request.error);});}finally{db.close();}}
