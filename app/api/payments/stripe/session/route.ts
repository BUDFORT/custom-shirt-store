import "server-only";
import { createCheckoutCartValidator } from "@/lib/checkout/cart-validator";
import { prismaCheckoutRepository } from "@/lib/checkout/repository";
import { stripeSandboxConfig } from "@/lib/payments/stripe/config";
import { createStripeGateway } from "@/lib/payments/stripe/gateway";
import { stripePaymentResponse } from "@/lib/payments/stripe/route";
import { createStripePaymentService } from "@/lib/payments/stripe/service";

const gateway=createStripeGateway(stripeSandboxConfig);
const service=createStripePaymentService({config:stripeSandboxConfig,validateCart:createCheckoutCartValidator(prismaCheckoutRepository).validate,gateway});
export async function POST(request:Request){return stripePaymentResponse(request,(input)=>service.create(input));}
