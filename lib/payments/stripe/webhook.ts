import "server-only";
import type Stripe from "stripe";
import { prisma } from "../../prisma.ts";
import { createStripeCheckoutVerificationService, type CheckoutIntentReader } from "./checkout-verification.ts";
import { stripeServerClient } from "./client.server.ts";
import { StripePaymentError } from "./errors.ts";

type WebhookConfig = { secretKey: string; webhookSecret: string };

export function createStripeWebhookGateway(config: () => WebhookConfig, database: CheckoutIntentReader = prisma as unknown as CheckoutIntentReader) {
  const checkoutVerifier = createStripeCheckoutVerificationService(config, database);
  return {
    verify(payload: string, signature: string) {
      try {
        return stripeServerClient(config().secretKey).webhooks.constructEvent(payload, signature, config().webhookSecret);
      } catch {
        throw new StripePaymentError("INVALID_REQUEST", "Invalid Stripe webhook signature.", 400);
      }
    },
    async retrieveVerifiedCheckout(event: Stripe.Event) {
      if (event.type !== "checkout.session.completed") throw new StripePaymentError("INVALID_REQUEST", "Unsupported Stripe event.", 400);
      if (event.livemode) throw new StripePaymentError("CONFIGURATION_ERROR", "Live Stripe events are not supported.", 503);
      const eventSession = event.data.object as Stripe.Checkout.Session;
      return checkoutVerifier.retrieveVerifiedCheckout(eventSession.id, {
        stripeEventId: event.id,
        eventType: "checkout.session.completed",
        providerCreatedAt: new Date(event.created * 1000),
        expectedSessionId: eventSession.id,
      });
    },
  };
}
