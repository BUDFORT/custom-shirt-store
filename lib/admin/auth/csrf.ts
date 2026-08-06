import { createHmac,timingSafeEqual } from "node:crypto";

export function createCsrfToken(token:string,secret:string){return createHmac("sha256",secret).update(`admin-csrf:${token}`).digest("base64url");}
export function verifyCsrfToken(candidate:string,token:string,secret:string){const expected=createCsrfToken(token,secret);const left=Buffer.from(candidate),right=Buffer.from(expected);return left.length===right.length&&timingSafeEqual(left,right);}
export function validateSameOrigin(request:Request){
  const origin=request.headers.get("origin");
  const host=request.headers.get("host");
  if(!origin||!host)return false;
  try{const parsed=new URL(origin);return parsed.host===host&&(parsed.protocol==="https:"||process.env.NODE_ENV!=="production");}catch{return false;}
}
