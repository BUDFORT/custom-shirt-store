import "server-only";
import type Stripe from "stripe";
import { checkedAdd, checkedMultiply } from "../../checkout/pricing/money.ts";
import { stripeServerClient } from "./client.server.ts";
import { StripePaymentError } from "./errors.ts";
import type { OrderAddressSnapshot, VerifiedStripeCheckout } from "./webhook-types.ts";

type WebhookConfig = { secretKey: string; webhookSecret: string };
const required = (value: string | null | undefined, message: string) => {
  if (!value) throw new StripePaymentError("STRIPE_UNAVAILABLE", message, 503);
  return value;
};
function address(value: Stripe.Address | null | undefined, recipient: string): OrderAddressSnapshot {
  if (!value) throw new StripePaymentError("STRIPE_UNAVAILABLE", "Verified Stripe address details are unavailable.", 503);
  return {
    recipient,
    line1: required(value.line1, "Verified Stripe address details are unavailable."),
    ...(value.line2 ? { line2: value.line2 } : {}),
    city: required(value.city, "Verified Stripe address details are unavailable."),
    region: required(value.state, "Verified Stripe address details are unavailable."),
    postalCode: required(value.postal_code, "Verified Stripe address details are unavailable."),
    countryCode: required(value.country, "Verified Stripe address details are unavailable.").toUpperCase(),
  };
}

export function createStripeWebhookGateway(config: () => WebhookConfig) {
  return {
    verify(payload: string, signature: string) {
      try {
        return stripeServerClient(config().secretKey).webhooks.constructEvent(payload, signature, config().webhookSecret);
      } catch {
        throw new StripePaymentError("INVALID_REQUEST", "Invalid Stripe webhook signature.", 400);
      }
    },
    async retrieveVerifiedCheckout(event: Stripe.Event): Promise<VerifiedStripeCheckout> {
      if (event.type !== "checkout.session.completed") throw new StripePaymentError("INVALID_REQUEST", "Unsupported Stripe event.", 400);
      if (event.livemode) throw new StripePaymentError("CONFIGURATION_ERROR", "Live Stripe events are not supported.", 503);
      const eventSession = event.data.object as Stripe.Checkout.Session;
      const stripe = stripeServerClient(config().secretKey);
      const session = await stripe.checkout.sessions.retrieve(eventSession.id, {
        expand: ["payment_intent.payment_method"],
      });
      if (session.livemode || session.mode !== "payment" || session.payment_status !== "paid") {
        throw new StripePaymentError("STRIPE_UNAVAILABLE", "Stripe payment has not been verified as paid.", 503);
      }
      const paymentIntent = typeof session.payment_intent === "string"
        ? await stripe.paymentIntents.retrieve(session.payment_intent, { expand: ["payment_method"] })
        : session.payment_intent;
      if (!paymentIntent || typeof paymentIntent === "string") throw new StripePaymentError("STRIPE_UNAVAILABLE", "Verified Stripe payment details are unavailable.", 503);
      const paymentMethod = typeof paymentIntent.payment_method === "string"
        ? await stripe.paymentMethods.retrieve(paymentIntent.payment_method)
        : paymentIntent.payment_method;
      if (!paymentMethod) throw new StripePaymentError("STRIPE_UNAVAILABLE", "Verified Stripe billing details are unavailable.", 503);
      const email = required(session.customer_details?.email ?? session.customer_email, "Verified Stripe customer details are unavailable.");
      const name = required(session.customer_details?.name ?? paymentMethod.billing_details.name ?? paymentIntent.shipping?.name, "Verified Stripe customer details are unavailable.");
      const lines = (await stripe.checkout.sessions.listLineItems(session.id, {
        limit: 100,
        expand: ["data.price.product"],
      })).data;
      if (!lines.length) throw new StripePaymentError("STRIPE_UNAVAILABLE", "Verified Stripe line items are unavailable.", 503);
      const taxEnabled = session.metadata?.snapshotVersion === "3";
      const items = lines.map((line) => {
        const price = line.price;
        if (!price || price.unit_amount === null || !line.quantity) throw new StripePaymentError("STRIPE_UNAVAILABLE", "Verified Stripe line items are invalid.", 503);
        const product = typeof price.product === "string" ? null : price.product;
        if (!product || product.deleted) throw new StripePaymentError("STRIPE_UNAVAILABLE", "Verified Stripe product details are unavailable.", 503);
        return {
          productId: required(product.metadata.productId, "Verified Stripe product identity is unavailable."),
          variantId: required(product.metadata.variantId, "Verified Stripe variant identity is unavailable."),
          ...(product.metadata.designId ? { designId: product.metadata.designId } : {}),
          sku: required(product.metadata.sku, "Verified Stripe SKU is unavailable."),
          productName: product.name,
          variantDescription: product.description ?? line.description ?? "Variant",
          unitPriceCents: price.unit_amount,
          quantity: line.quantity,
          lineTotalCents: checkedMultiply(price.unit_amount, line.quantity),
        };
      });
      const subtotal = items.reduce((sum, item) => checkedAdd(sum, item.lineTotalCents), 0);
      const amountSubtotal = session.amount_subtotal ?? subtotal;
      const discount = session.total_details?.amount_discount ?? 0;
      const shipping = session.total_details?.amount_shipping ?? 0;
      const tax = session.total_details?.amount_tax ?? 0;
      if (session.amount_total === null || session.currency !== "usd" || amountSubtotal !== subtotal || discount !== 0 || (!taxEnabled && tax !== 0) || checkedAdd(checkedAdd(subtotal, shipping), tax) !== session.amount_total) {
        throw new StripePaymentError("PRICING_UNAVAILABLE", "Verified Stripe totals are inconsistent.", 503);
      }
      const shippingTax = session.shipping_cost?.amount_tax ?? 0;
      const taxResult = taxEnabled ? {
        provider: "stripe-tax" as const,
        providerResultIdentity: session.id,
        totalTaxCents: tax,
        shippingTaxCents: shippingTax,
        lineTaxes: lines.map((line, index) => {
          const price = line.price;
          const product = price && typeof price.product !== "string" ? price.product : null;
          const item = items[index];
          if (!product || product.deleted || !product.tax_code) throw new StripePaymentError("PRICING_UNAVAILABLE", "Verified Stripe tax details are unavailable.", 503);
          return { productId: item.productId, variantId: item.variantId, stripeTaxCode: String(product.tax_code), taxCents: line.amount_tax };
        }),
      } : undefined;
      const phone = session.customer_details?.phone ?? paymentMethod.billing_details.phone;
      return {
        stripeEventId: event.id,
        stripeCheckoutSessionId: session.id,
        stripePaymentIntentId: paymentIntent.id,
        eventType: "checkout.session.completed",
        currency: "USD",
        customer: { email, name, ...(phone ? { phone } : {}) },
        shippingAddress: address(paymentIntent.shipping?.address, paymentIntent.shipping?.name ?? name),
        billingAddress: address(paymentMethod.billing_details.address, paymentMethod.billing_details.name ?? name),
        items,
        subtotalCents: subtotal,
        discountCents: 0,
        shippingCents: shipping,
        taxCents: tax,
        totalCents: session.amount_total,
        ...(taxResult ? { taxResult } : {}),
        paidAt: new Date(event.created * 1000),
        providerCreatedAt: new Date(event.created * 1000),
        intentMetadata:{...(session.metadata?.checkoutIntentId?{checkoutIntentId:session.metadata.checkoutIntentId}:{}),...(session.metadata?.snapshotHash?{snapshotHash:session.metadata.snapshotHash}:{}),...(session.metadata?.snapshotVersion&&Number.isInteger(Number(session.metadata.snapshotVersion))?{snapshotVersion:Number(session.metadata.snapshotVersion)}:{}),...(session.metadata?.correlationId?{correlationId:session.metadata.correlationId}:{})},
      };
    },
  };
}
