import { scrypt as scryptCallback,timingSafeEqual } from "node:crypto";
function scrypt(password:string,salt:Buffer,length:number,options:{N:number;r:number;p:number;maxmem:number}){return new Promise<Buffer>((resolve,reject)=>scryptCallback(password,salt,length,options,(error,key)=>error?reject(error):resolve(key)));}
export function isSupportedScryptHash(encoded:string){const [algorithm,nValue,rValue,pValue,saltHex,hashHex,...rest]=encoded.split("$");return algorithm==="scrypt"&&!rest.length&&nValue==="16384"&&rValue==="8"&&pValue==="1"&&/^[a-f\d]{32,128}$/i.test(saltHex??"")&&/^[a-f\d]{64,128}$/i.test(hashHex??"");}
export async function verifyAdminPassword(password:string,encoded:string){
  if(password.length<1||password.length>256||!isSupportedScryptHash(encoded))return false;
  const [,nValue,rValue,pValue,saltHex,hashHex]=encoded.split("$");
  const N=Number(nValue),r=Number(rValue),p=Number(pValue);const expected=Buffer.from(hashHex,"hex");
  try{const actual=await scrypt(password,Buffer.from(saltHex,"hex"),expected.length,{N,r,p,maxmem:64*1024*1024});return actual.length===expected.length&&timingSafeEqual(actual,expected);}catch{return false;}
}
