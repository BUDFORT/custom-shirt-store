import { NextResponse } from "next/server";
import { parseRevalidate, readJsonBody } from "@/lib/cart-validation/request";
import { errorResponse, enforceDevelopmentRateLimit } from "@/lib/cart-validation/route";
import { cartValidationService } from "@/lib/cart-validation/service";
import { getDesignOwner } from "@/lib/designs/session";

export const dynamic="force-dynamic";
export async function POST(request:Request){try{enforceDevelopmentRateLimit(request);const input=parseRevalidate(await readJsonBody(request));const owner=input.items.some((item)=>item.storageVersion===2&&item.designId)?await getDesignOwner():null;return NextResponse.json(await cartValidationService.revalidate(input,{ownerKeyHash:owner?.ownerKeyHash}),{headers:{"Cache-Control":"no-store"}});}catch(error){return errorResponse(error);}}
