/** Local-only, unpaid Embedded Checkout smoke test. Never use as a production seed. */
import "dotenv/config";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.ts";
import { createCheckoutCartValidator } from "../lib/checkout/cart-validator.ts";
import { prismaCheckoutRepository } from "../lib/checkout/repository.ts";
import { loadValidatedDesigns } from "../lib/designs/service.ts";
import { checkoutIntentRepository } from "../lib/payments/stripe/checkout-intent-repository.ts";
import { stripeSandboxConfig } from "../lib/payments/stripe/config.ts";
import { createEmbeddedStripeGateway } from "../lib/payments/stripe/gateway.ts";
import { createEmbeddedStripePaymentService } from "../lib/payments/stripe/service.ts";

async function main() {
  const config = stripeSandboxConfig(process.env);
  const variant = await prisma.productVariant.findUniqueOrThrow({
    where: { sku: "TEST-ONLY-MYLAR-5X8-50-F" },
    select: { id: true },
  });
  const gateway = createEmbeddedStripeGateway(stripeSandboxConfig);
  const service = createEmbeddedStripePaymentService({
    config: stripeSandboxConfig,
    validateCart: createCheckoutCartValidator(
      prismaCheckoutRepository,
      loadValidatedDesigns,
    ).validate,
    loadDesigns: loadValidatedDesigns,
    intentRepository: checkoutIntentRepository,
    gateway: {
      ...gateway,
      async createEmbeddedCheckout(input, options) {
        try {
          return await gateway.createEmbeddedCheckout(input, options);
        } catch (error) {
          console.error(error);
          throw error;
        }
      },
    },
  });
  const result = await service.createEmbedded({
    cart: {
      cartId: `local-smoke-${randomUUID()}`,
      cartRevision: 1,
      items: [
        { lineId: "local-smoke-line", variantId: variant.id, quantity: 1 },
      ],
    },
  });
  const session = await new Stripe(config.secretKey).checkout.sessions.retrieve(
    result.sessionId,
  );
  const options =
    (
      session as unknown as {
        shipping_options?: Array<{ shipping_rate?: string }>;
      }
    ).shipping_options ?? [];
  console.log(
    JSON.stringify({
      sessionId: result.sessionId,
      clientSecretReturned: Boolean(result.clientSecret),
      rateIdsInOrder: options.map((option) => option.shipping_rate),
      unpaid: session.payment_status !== "paid",
      currency: session.currency,
    }),
  );
}
main().finally(() => prisma.$disconnect());
