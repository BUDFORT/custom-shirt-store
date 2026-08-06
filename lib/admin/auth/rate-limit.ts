import { AdminAuthError } from "./errors.ts";
const attempts=new Map<string,{count:number;reset:number}>();
export function enforceAdminRateLimit(request:Request,scope:"login"|"write",now=Date.now()){
  const forwarded=request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();const key=`${scope}:${forwarded||"local"}`;const current=attempts.get(key);const limit=scope==="login"?8:30;const windowMs=60_000;
  if(!current||current.reset<=now){attempts.set(key,{count:1,reset:now+windowMs});return;}
  if(current.count>=limit)throw new AdminAuthError("RATE_LIMITED","Too many requests. Please wait and try again.",429);current.count+=1;
}
export function resetAdminRateLimits(){attempts.clear();}
