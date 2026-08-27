import "server-only";
import { prisma } from "../../prisma.ts";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { CheckoutIntentSnapshot } from "./checkout-intent.ts";
import { checkoutSnapshotJson } from "./checkout-intent.ts";

type CheckoutIntentWriter=Pick<PrismaClient,"checkoutIntent">;
type CheckoutIntentStatus="CREATED"|"SESSION_CREATED"|"PAYMENT_RECEIVED"|"EXPIRED"|"CANCELLED"|"SESSION_CREATION_FAILED"|"ORDER_CREATED"|"REVIEW_REQUIRED";

const sameTime=(left:Date|null,right:Date|null)=>left?.getTime()===right?.getTime();
const transitionError=(id:string,from:CheckoutIntentStatus|null,to:CheckoutIntentStatus)=>new Error(`Invalid CheckoutIntent transition ${from??"MISSING"} -> ${to} for ${id}.`);

function snapshotCustomerId(snapshot:CheckoutIntentSnapshot){return "customerId" in snapshot?snapshot.customerId??null:null;}
function snapshotCartIdentity(snapshot:CheckoutIntentSnapshot){return{cartId:"cartId" in snapshot?snapshot.cartId:null,cartRevision:"cartRevision" in snapshot?snapshot.cartRevision:null};}

async function currentStatus(database:CheckoutIntentWriter,id:string){return database.checkoutIntent.findUnique({where:{id},select:{status:true,stripeCheckoutSessionId:true,stripeCheckoutSessionExpiresAt:true,paymentRecord:{select:{order:{select:{id:true}}}}}});}

export async function markSessionCreated(database:CheckoutIntentWriter,input:{id:string;stripeCheckoutSessionId:string;stripeCheckoutSessionExpiresAt:Date|null}){const updated=await database.checkoutIntent.updateMany({where:{id:input.id,stripeCheckoutSessionId:null,status:{in:["CREATED","SESSION_CREATION_FAILED"]}},data:{stripeCheckoutSessionId:input.stripeCheckoutSessionId,stripeCheckoutSessionExpiresAt:input.stripeCheckoutSessionExpiresAt,status:"SESSION_CREATED"}});if(updated.count===1)return;const existing=await currentStatus(database,input.id);if(existing?.status==="SESSION_CREATED"&&existing.stripeCheckoutSessionId===input.stripeCheckoutSessionId&&sameTime(existing.stripeCheckoutSessionExpiresAt,input.stripeCheckoutSessionExpiresAt))return;throw transitionError(input.id,existing?.status??null,"SESSION_CREATED");}

export async function markPaymentReceived(database:CheckoutIntentWriter,id:string){const updated=await database.checkoutIntent.updateMany({where:{id,status:{in:["CREATED","SESSION_CREATED","PAYMENT_RECEIVED"]}},data:{status:"PAYMENT_RECEIVED"}});if(updated.count===1)return;const existing=await currentStatus(database,id);if(existing?.status==="ORDER_CREATED"||existing?.status==="REVIEW_REQUIRED")return;throw transitionError(id,existing?.status??null,"PAYMENT_RECEIVED");}

export async function markOrderCreated(database:CheckoutIntentWriter,id:string){const updated=await database.checkoutIntent.updateMany({where:{id,status:"PAYMENT_RECEIVED"},data:{status:"ORDER_CREATED"}});if(updated.count===1)return;const existing=await currentStatus(database,id);if(existing?.status==="ORDER_CREATED"&&existing.paymentRecord?.order)return;throw transitionError(id,existing?.status??null,"ORDER_CREATED");}

export async function markReviewRequired(database:CheckoutIntentWriter,id:string){const updated=await database.checkoutIntent.updateMany({where:{id,status:{in:["CREATED","SESSION_CREATED","PAYMENT_RECEIVED","REVIEW_REQUIRED"]}},data:{status:"REVIEW_REQUIRED"}});if(updated.count===1)return;const existing=await currentStatus(database,id);if(existing?.status==="REVIEW_REQUIRED")return;throw transitionError(id,existing?.status??null,"REVIEW_REQUIRED");}

export const checkoutIntentRepository={
  create(input:{id:string;correlationId:string;idempotencyKeyHash:string;snapshotHash:string;snapshot:CheckoutIntentSnapshot;expiresAt:Date;customerId?:string|null;cartId?:string|null;cartRevision?:number|null}){const p=input.snapshot.pricing,identity=snapshotCartIdentity(input.snapshot),customerId=snapshotCustomerId(input.snapshot),expectedCustomerId=input.customerId??null,expectedCartId=input.cartId??identity.cartId,expectedCartRevision=input.cartRevision??identity.cartRevision;if(expectedCustomerId!==customerId)throw new Error("Checkout intent customer identity mismatch.");if(input.snapshot.schemaVersion>=4&&(!identity.cartId||!identity.cartRevision))throw new Error("Checkout intent snapshot is missing cart identity.");if(expectedCartId!==identity.cartId||expectedCartRevision!==identity.cartRevision)throw new Error("Checkout intent cart identity mismatch.");return prisma.checkoutIntent.create({data:{id:input.id,status:"CREATED",source:"STOREFRONT",snapshotVersion:input.snapshot.schemaVersion,snapshot:checkoutSnapshotJson(input.snapshot),snapshotHash:input.snapshotHash,cartId:identity.cartId,cartRevision:identity.cartRevision,customerId,customerEmail:input.snapshot.customer.email,currency:p.currency,subtotalCents:p.subtotalCents,discountCents:p.discountCents,shippingCents:p.shippingCents,taxCents:p.taxCents,totalCents:p.totalCents,correlationId:input.correlationId,idempotencyKeyHash:input.idempotencyKeyHash,expiresAt:input.expiresAt},select:{id:true}});},
  findByCartRevision(cartId:string,cartRevision:number){return prisma.checkoutIntent.findMany({where:{cartId,cartRevision},select:{id:true,status:true,stripeCheckoutSessionId:true,createdAt:true},orderBy:{createdAt:"desc"}});},
  markSessionCreated(input:{id:string;stripeCheckoutSessionId:string;stripeCheckoutSessionExpiresAt:Date|null}){return markSessionCreated(prisma,input);},
  linkSession(id:string,stripeCheckoutSessionId:string,stripeCheckoutSessionExpiresAt:Date|null=null){return markSessionCreated(prisma,{id,stripeCheckoutSessionId,stripeCheckoutSessionExpiresAt});},
  markPaymentReceived(id:string){return markPaymentReceived(prisma,id);},
  markOrderCreated(id:string){return markOrderCreated(prisma,id);},
  markReviewRequired(id:string){return markReviewRequired(prisma,id);},
  markSessionCreationFailed(id:string){return prisma.checkoutIntent.updateMany({where:{id,status:"CREATED"},data:{status:"SESSION_CREATION_FAILED"}});},
};
