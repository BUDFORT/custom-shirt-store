import type { CartValidationErrorDto, RevalidateCartRequest, RevalidateCartResponse, ValidateAddRequest, ValidateAddResponse } from "./types.ts";
export class CartApiError extends Error{constructor(public code:string,message:string,public maximumQuantity?:number){super(message);}}
async function post<T>(url:string,body:unknown):Promise<T>{const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});const value=await response.json() as T|CartValidationErrorDto;if(!response.ok){const error=(value as CartValidationErrorDto).error;throw new CartApiError(error?.code??"VALIDATION_UNAVAILABLE",error?.message??"We couldn’t verify availability.",error?.maximumQuantity);}return value as T;}
export const validateAdd=(input:ValidateAddRequest)=>post<ValidateAddResponse>("/api/cart/items/validate",input);
export const revalidateCart=(input:RevalidateCartRequest)=>post<RevalidateCartResponse>("/api/cart/revalidate",input);
