import "server-only";
import { prisma } from "@/lib/prisma";
import { stripeWebhookConfig } from "@/lib/payments/stripe/config";
import { StripePaymentError,sanitizedStripePaymentError } from "@/lib/payments/stripe/errors";
import { createPaymentReconciliationService } from "@/lib/payments/stripe/reconciliation-service";
import { createStripeWebhookGateway } from "@/lib/payments/stripe/webhook";
import { createWebhookService } from "@/lib/payments/stripe/webhook-service";

const MAX_WEBHOOK_BYTES=1_000_000;
const service=createWebhookService(createStripeWebhookGateway(stripeWebhookConfig),createPaymentReconciliationService(prisma));
export async function POST(request:Request){try{const signature=request.headers.get("stripe-signature");if(!signature)throw new StripePaymentError("INVALID_REQUEST","Missing Stripe webhook signature.",400);const declared=Number(request.headers.get("content-length")??0);if(Number.isFinite(declared)&&declared>MAX_WEBHOOK_BYTES)throw new StripePaymentError("INVALID_REQUEST","Stripe webhook payload is too large.",413);const payload=await request.text();if(new TextEncoder().encode(payload).byteLength>MAX_WEBHOOK_BYTES)throw new StripePaymentError("INVALID_REQUEST","Stripe webhook payload is too large.",413);const result=await service.handle(payload,signature);return Response.json({received:true,status:result.status},{status:200,headers:{"Cache-Control":"no-store"}});}catch(error){const safe=sanitizedStripePaymentError(error);const status=safe.status===400||safe.status===413?safe.status:500;return Response.json({error:{code:safe.code,message:status===500?"Stripe webhook processing failed and will be retried.":safe.message}},{status,headers:{"Cache-Control":"no-store"}});}}
