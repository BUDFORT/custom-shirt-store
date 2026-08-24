import { customDesignConfig } from "@/lib/designs/config";
import { designResponse,designSuccess } from "@/lib/designs/route";
import { assertDesignRequest,parseAssetInitiation,readDesignJson } from "@/lib/designs/request";
import { requireDesignOwner } from "@/lib/designs/session";
import { designService } from "@/lib/designs/service";
export const runtime="nodejs";
export async function POST(request:Request){try{assertDesignRequest(request);const config=customDesignConfig();if(!config.enabled)throw new Error("Custom designs disabled");const owner=await requireDesignOwner(true);const input=parseAssetInitiation(await readDesignJson(request));return designSuccess(await designService.initiateAsset(input,owner.ownerKeyHash,config.pendingTtlHours),201);}catch(error){return designResponse(error);}}
