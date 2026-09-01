export function createStripeGateway(
  config: () => StripeSandboxConfig,
): StripeGateway {
  return {
    async createCheckout(input, options) {
      const stripe = stripeServerClient(config().secretKey),
        shipping: Stripe.Checkout.SessionCreateParams.PaymentIntentData.Shipping =
          {
            name: input.shippingAddress.recipient,
            address: {
              line1: input.shippingAddress.line1,
              line2: input.shippingAddress.line2,
              city: input.shippingAddress.city,
              state: input.shippingAddress.region,
              postal_code: input.shippingAddress.postalCode,
              country: input.shippingAddress.countryCode,
            },
          },
        intentMetadata = {
          checkoutIntentId: options.checkoutIntent.id,
          snapshotHash: options.checkoutIntent.snapshotHash,
          snapshotVersion: String(options.checkoutIntent.snapshotVersion),
          correlationId: options.checkoutIntent.correlationId,
          sandbox: "true",
        };
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          customer_email: input.customerEmail,
          line_items: input.items.map((item) => ({
            quantity: item.quantity,
            price_data: {
              currency: input.currency,
              unit_amount: item.unitAmountCents,
              product_data: {
                name: item.productName,
                description: item.variantDescription,
                metadata: {
                  productId: item.productId,
                  variantId: item.variantId,
                  sku: item.sku,
                  ...(item.designId ? { designId: item.designId } : {}),
                },
              },
            },
          })),
          shipping_options: config().shippingRateIds.map((shipping_rate) => ({
            shipping_rate,
          })),
          shipping_address_collection: { allowed_countries: ["US"] },
          automatic_tax: { enabled: false },
          allow_promotion_codes: false,
          payment_intent_data: { shipping, metadata: intentMetadata },
          metadata: intentMetadata,
          success_url: `${options.siteUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${options.siteUrl}/checkout/cancelled`,
        },
        { idempotencyKey: options.idempotencyKey },
      );
      return {
        id: session.id,
        url: session.url,
        expiresAt: session.expires_at
          ? new Date(session.expires_at * 1000)
          : null,
      };
    },
  };
}
export function createEmbeddedStripeGateway(
  config: () => StripeSandboxConfig,
): EmbeddedStripeGateway {
  const hosted = createStripeGateway(config);
  return {
    ...hosted,
    async createEmbeddedCheckout(input, options) {
      const stripe = stripeServerClient(config().secretKey),
        metadata = {
          checkoutIntentId: options.checkoutIntent.id,
          snapshotHash: options.checkoutIntent.snapshotHash,
          snapshotVersion: String(options.checkoutIntent.snapshotVersion),
          correlationId: options.checkoutIntent.correlationId,
          sandbox: "true",
          integration: "embedded",
        };
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          ui_mode: "embedded_page",
          redirect_on_completion: "always",
          ...(input.customer?.stripeCustomerId
            ? { customer: input.customer.stripeCustomerId }
            : { customer_creation: "always" as const }),
          line_items: input.items.map((item) => ({
            quantity: item.quantity,
            price_data: {
              currency: input.currency,
              unit_amount: item.unitAmountCents,
              product_data: {
                name: item.productName,
                description: item.variantDescription,
                metadata: {
                  productId: item.productId,
                  variantId: item.variantId,
                  sku: item.sku,
                  ...(item.designId ? { designId: item.designId } : {}),
                },
              },
            },
          })),
          shipping_options: config().shippingRateIds.map((shipping_rate) => ({
            shipping_rate,
          })),
          automatic_tax: { enabled: false },
          allow_promotion_codes: false,
          customer_update: input.customer?.stripeCustomerId
            ? { address: "auto", name: "auto", shipping: "auto" }
            : undefined,
          shipping_address_collection: { allowed_countries: ["US"] },
          billing_address_collection: "auto",
          phone_number_collection: { enabled: true },
          payment_intent_data: { metadata },
          metadata,
          return_url: `${options.siteUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        },
        { idempotencyKey: options.idempotencyKey },
      );
      if (!session.client_secret)
        throw new StripePaymentError(
          "STRIPE_UNAVAILABLE",
          "Stripe did not return an embedded checkout client secret.",
          502,
        );
      return {
        id: session.id,
        clientSecret: session.client_secret,
        expiresAt: session.expires_at
          ? new Date(session.expires_at * 1000)
          : null,
      };
    },
  };
}
import "server-only";
import type Stripe from "stripe";
import { stripeServerClient } from "./client.server.ts";
import { StripePaymentError } from "./errors.ts";
import type {
  EmbeddedStripeGateway,
  StripeGateway,
  StripeSandboxConfig,
} from "./types.ts";
