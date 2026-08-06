import { MAX_ARTWORK_BYTES } from "@/lib/designs/types";
import { DesignError } from "@/lib/designs/errors";
import { assertDesignRequest } from "@/lib/designs/request";
import { assetIdFrom,designResponse,designSuccess } from "@/lib/designs/route";
import { requireDesignOwner } from "@/lib/designs/session";
import { designService } from "@/lib/designs/service";
export const runtime="nodejs";
export async function PUT(request:Request,{params}:{params:Promise<{assetId:string}>}){try{assertDesignRequest(request);const contentType=request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();if(!contentType)throw new DesignError("INVALID_REQUEST","Artwork content type is required.",400);const declared=Number(request.headers.get("content-length")??0);if(declared>MAX_ARTWORK_BYTES)throw new DesignError("INVALID_REQUEST","Artwork exceeds 10 MB.",413);const bytes=Buffer.from(await request.arrayBuffer());if(bytes.length>MAX_ARTWORK_BYTES)throw new DesignError("INVALID_REQUEST","Artwork exceeds 10 MB.",413);const owner=await requireDesignOwner(false);const {assetId}=await params;return designSuccess(await designService.uploadAsset(assetIdFrom(assetId),owner.ownerKeyHash,bytes,contentType));}catch(error){return designResponse(error);}}
