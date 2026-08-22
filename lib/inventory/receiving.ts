import "server-only";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { AdminPrincipal } from "../admin/auth/types.ts";
import { createInventoryTransaction } from "./ledger.ts";
import { recordAuditEvent } from "../admin/audit.ts";
import { publishDomainEvent } from "../domain-events.ts";

export async function receiveInventory(database:PrismaClient,principal:AdminPrincipal,input:{variantId:string;quantity:number;sourceId:string;reason?:string}){
  if(!Number.isInteger(input.quantity)||input.quantity<1||input.quantity>100000)throw new Error("Receipt quantity is invalid.");
  if(!input.sourceId||input.sourceId.length>120)throw new Error("Receipt reference is invalid.");
  return database.$transaction(async tx=>{const inventory=await tx.inventory.findUnique({where:{productVariantId:input.variantId},select:{productVariantId:true,quantity:true}});if(!inventory)throw new Error("Inventory record was not found.");const updated=await tx.inventory.update({where:{productVariantId:input.variantId},data:{quantity:{increment:input.quantity}},select:{quantity:true}});const entry=await createInventoryTransaction(tx,{productVariantId:input.variantId,type:"RECEIPT",quantityDelta:input.quantity,balanceAfter:updated.quantity,sourceType:"PURCHASE_RECEIPT",sourceId:input.sourceId,reason:input.reason??"Inventory receipt",actorSubject:principal.subject});await recordAuditEvent(tx,principal,{action:"inventory.received",resourceType:"Inventory",resourceId:input.variantId,metadata:{quantity:input.quantity,sourceId:input.sourceId}});await publishDomainEvent(tx,{eventKey:`inventory.received:${entry.id}`,eventType:"inventory.received",aggregateType:"Inventory",aggregateId:input.variantId,payload:{variantId:input.variantId,quantity:input.quantity,transactionId:entry.id}});return{variantId:input.variantId,quantity:updated.quantity,transactionId:entry.id};});
}
