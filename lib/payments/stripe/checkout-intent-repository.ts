import "server-only";
import { prisma } from "../../prisma.ts";
import type { CheckoutIntentSnapshot } from "./checkout-intent.ts";
import { checkoutSnapshotJson } from "./checkout-intent.ts";

export const checkoutIntentRepository={
  create(input:{id:string;correlationId:string;idempotencyKeyHash:string;snapshotHash:string;snapshot:CheckoutIntentSnapshot;expiresAt:Date}){const p=input.snapshot.pricing;return prisma.checkoutIntent.create({data:{id:input.id,status:"CREATED",source:"STOREFRONT",snapshotVersion:input.snapshot.schemaVersion,snapshot:checkoutSnapshotJson(input.snapshot),snapshotHash:input.snapshotHash,customerEmail:input.snapshot.customer.email,currency:p.currency,subtotalCents:p.subtotalCents,discountCents:p.discountCents,shippingCents:p.shippingCents,taxCents:p.taxCents,totalCents:p.totalCents,correlationId:input.correlationId,idempotencyKeyHash:input.idempotencyKeyHash,expiresAt:input.expiresAt},select:{id:true}});},
  async linkSession(id:string,stripeCheckoutSessionId:string){const updated=await prisma.checkoutIntent.updateMany({where:{id,stripeCheckoutSessionId:null,status:{in:["CREATED","SESSION_CREATION_FAILED"]}},data:{stripeCheckoutSessionId,status:"SESSION_CREATED"}});if(updated.count===1)return;const existing=await prisma.checkoutIntent.findUnique({where:{id},select:{stripeCheckoutSessionId:true}});if(existing?.stripeCheckoutSessionId!==stripeCheckoutSessionId)throw new Error("Checkout intent linkage failed.");},
  markSessionCreationFailed(id:string){return prisma.checkoutIntent.updateMany({where:{id,status:"CREATED"},data:{status:"SESSION_CREATION_FAILED"}});},
};
