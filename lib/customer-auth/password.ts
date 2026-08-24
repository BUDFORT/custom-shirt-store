import { randomBytes,scrypt as scryptCallback,timingSafeEqual } from "node:crypto";

function scrypt(password:string,salt:Buffer,length:number,options:{N:number;r:number;p:number;maxmem:number}){
  return new Promise<Buffer>((resolve,reject)=>scryptCallback(password,salt,length,options,(error,key)=>error?reject(error):resolve(key)));
}

export function normalizeCustomerEmail(email:string){return email.trim().toLowerCase();}
export function isValidCustomerEmail(email:string){const normalized=normalizeCustomerEmail(email);return normalized.length>3&&normalized.length<=254&&normalized.includes("@");}
export function isSupportedCustomerPasswordHash(encoded:string){const [algorithm,nValue,rValue,pValue,saltHex,hashHex,...rest]=encoded.split("$");return algorithm==="scrypt"&&!rest.length&&nValue==="16384"&&rValue==="8"&&pValue==="1"&&/^[a-f\d]{32,128}$/i.test(saltHex??"")&&/^[a-f\d]{64,128}$/i.test(hashHex??"");}
export async function hashCustomerPassword(password:string){const salt=randomBytes(16);const key=await scrypt(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});return`scrypt$16384$8$1$${salt.toString("hex")}$${key.toString("hex")}`;}
export async function verifyCustomerPassword(password:string,encoded:string){if(password.length<8||password.length>256||!isSupportedCustomerPasswordHash(encoded))return false;const [,nValue,rValue,pValue,saltHex,hashHex]=encoded.split("$");const expected=Buffer.from(hashHex,"hex");try{const actual=await scrypt(password,Buffer.from(saltHex,"hex"),expected.length,{N:Number(nValue),r:Number(rValue),p:Number(pValue),maxmem:64*1024*1024});return actual.length===expected.length&&timingSafeEqual(actual,expected);}catch{return false;}}
