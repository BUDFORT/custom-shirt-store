import { NextResponse } from "next/server";
import { parseValidateAdd, readJsonBody } from "@/lib/cart-validation/request";
import { errorResponse, enforceDevelopmentRateLimit } from "@/lib/cart-validation/route";
import { cartValidationService } from "@/lib/cart-validation/service";

export const dynamic="force-dynamic";
export async function POST(request:Request){try{enforceDevelopmentRateLimit(request);const input=parseValidateAdd(await readJsonBody(request));return NextResponse.json(await cartValidationService.validateAdd(input),{headers:{"Cache-Control":"no-store"}});}catch(error){return errorResponse(error);}}
