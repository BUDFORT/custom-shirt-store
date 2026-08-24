import "server-only";
import { DesignError, safeDesignError } from "./errors.ts";

export function designResponse(error:unknown){const safe=safeDesignError(error);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:{"Cache-Control":"no-store"}});}
export function designSuccess(body:unknown,status=200){return Response.json(body,{status,headers:{"Cache-Control":"no-store"}});}
export function assetIdFrom(value:string){if(!/^[a-z0-9_-]{10,100}$/i.test(value))throw new DesignError("INVALID_REQUEST","The artwork reference is invalid.",400);return value;}
