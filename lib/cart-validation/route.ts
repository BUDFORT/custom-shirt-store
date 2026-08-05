import { CartValidationError, sanitizedError } from "./errors.ts";

const requests=new Map<string,{count:number;resetAt:number}>();
export function enforceDevelopmentRateLimit(request:Request){if(process.env.NODE_ENV==="production")return;const key=request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()??"local";const now=Date.now();const current=requests.get(key);if(!current||current.resetAt<=now){requests.set(key,{count:1,resetAt:now+60_000});return;}current.count+=1;if(current.count>120)throw new CartValidationError("RATE_LIMITED","Too many cart requests. Please wait and try again.",429);}
export function errorResponse(error:unknown){const safe=sanitizedError(error);return Response.json({error:{code:safe.code,message:safe.message,...(safe.maximumQuantity===undefined?{}:{maximumQuantity:safe.maximumQuantity})}},{status:safe.status});}
