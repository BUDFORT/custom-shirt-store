import "server-only";
import { createCheckoutCartValidator } from "@/lib/checkout/cart-validator";
import { prismaCheckoutRepository } from "@/lib/checkout/repository";
import { getCurrentCustomer } from "@/lib/customer-auth/session";
import { loadValidatedDesigns } from "@/lib/designs/service";
import { getDesignOwner } from "@/lib/designs/session";
import { checkoutIntentRepository } from "@/lib/payments/stripe/checkout-intent-repository";
import { stripeSandboxConfig } from "@/lib/payments/stripe/config";
import { createEmbeddedStripeGateway } from "@/lib/payments/stripe/gateway";
import { embeddedStripePaymentResponse } from "@/lib/payments/stripe/route";
import { createEmbeddedStripePaymentService } from "@/lib/payments/stripe/service";

export const dynamic="force-dynamic";
const service=createEmbeddedStripePaymentService({config:stripeSandboxConfig,validateCart:createCheckoutCartValidator(prismaCheckoutRepository,loadValidatedDesigns).validate,loadDesigns:loadValidatedDesigns,intentRepository:checkoutIntentRepository,gateway:createEmbeddedStripeGateway(stripeSandboxConfig)});
export async function POST(request:Request){const [owner,customer]=await Promise.all([getDesignOwner(),getCurrentCustomer()]);return embeddedStripePaymentResponse(request,(input)=>service.createEmbedded(input,{ownerKeyHash:owner?.ownerKeyHash,customerId:customer?.id,customerEmail:customer?.email,stripeCustomerId:customer?.stripeCustomerId}));}
