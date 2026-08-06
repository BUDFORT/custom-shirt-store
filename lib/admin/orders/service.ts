import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { AdminPrincipal } from "../auth/types.ts";
import { AdminAuthError } from "../auth/errors.ts";
import { isValidTransition } from "./status.ts";
import type { FulfillmentStatus } from "./types.ts";

export function createAdminOrdersService(database:PrismaClient){return{
  async transition(input:{orderNumber:string;toStatus:FulfillmentStatus;expectedVersion:number},principal:AdminPrincipal){
    if(principal.role!=="ADMIN")throw new AdminAuthError("FORBIDDEN","Admin authorization is required.",403);
    try{return await database.$transaction(async(tx)=>{const order=await tx.order.findFirst({where:{orderNumber:input.orderNumber,paymentEvent:{isNot:null}},select:{id:true,orderNumber:true,status:true,fulfillmentStatus:true,version:true}});if(!order)throw new AdminAuthError("ORDER_NOT_FOUND","Verified order was not found.",404);if(order.version!==input.expectedVersion)throw new AdminAuthError("STALE_ORDER","This order changed in another session. Refresh and try again.",409);if(!isValidTransition(order.fulfillmentStatus,input.toStatus))throw new AdminAuthError("INVALID_TRANSITION","That fulfillment transition is not allowed.",409);const now=new Date();const updated=await tx.order.updateMany({where:{id:order.id,version:input.expectedVersion,fulfillmentStatus:order.fulfillmentStatus},data:{fulfillmentStatus:input.toStatus,fulfillmentUpdatedAt:now,version:{increment:1}}});if(updated.count!==1)throw new AdminAuthError("STALE_ORDER","This order changed in another session. Refresh and try again.",409);await tx.orderFulfillmentEvent.create({data:{orderId:order.id,fromStatus:order.fulfillmentStatus,toStatus:input.toStatus,actorSubject:principal.subject,orderVersion:input.expectedVersion+1}});return Object.freeze({orderNumber:order.orderNumber,fulfillmentStatus:input.toStatus,fulfillmentUpdatedAt:now.toISOString(),version:input.expectedVersion+1});});}catch(error){if(error instanceof AdminAuthError)throw error;throw new AdminAuthError("DATABASE_UNAVAILABLE","The fulfillment update could not be completed.",503);}
  }
};}
