import "server-only";
import type Stripe from "stripe";
import { checkedAdd } from "../../checkout/pricing/money.ts";
import {
  hashAuthorizedCheckoutSnapshot,
  parseAuthorizedCheckoutSnapshot,
} from "./checkout-intent.ts";
import { stripeServerClient } from "./client.server.ts";
import { StripePaymentError } from "./errors.ts";
import { stripeCollectedCheckoutSnapshot } from "./embedded-checkout-intent.ts";
import type {
  OrderAddressSnapshot,
  VerifiedCheckoutFacts,
} from "./webhook-types.ts";
type Intent = {
  id: string;
  snapshot: unknown;
  snapshotHash: string;
  cartId: string | null;
  cartRevision: number | null;
  currency: string;
  correlationId: string;
  stripeCheckoutSessionId: string | null;
};
export type CheckoutIntentReader = {
  checkoutIntent: {
    findUnique(a: {
      where: { id: string };
      select: Record<string, boolean>;
    }): Promise<Intent | null>;
    update?(a: {
      where: { id: string };
      data: Record<string, unknown>;
    }): Promise<unknown>;
  };
  customer?: {
    updateMany(a: {
      where: Record<string, unknown>;
      data: { stripeCustomerId: string };
    }): Promise<{ count: number }>;
  };
};
type Client = {
  checkout: {
    sessions: {
      retrieve(
        i: string,
        p?: Stripe.Checkout.SessionRetrieveParams,
      ): Promise<Stripe.Checkout.Session>;
    };
  };
  paymentIntents: {
    retrieve(
      i: string,
      p?: Stripe.PaymentIntentRetrieveParams,
    ): Promise<Stripe.PaymentIntent>;
  };
  paymentMethods: { retrieve(i: string): Promise<Stripe.PaymentMethod> };
};
const error = (code: string, message: string, status = 503) =>
  new StripePaymentError(
    ["AMOUNT_MISMATCH", "CURRENCY_MISMATCH", "SNAPSHOT_HASH_MISMATCH"].includes(
      code,
    )
      ? "PRICING_UNAVAILABLE"
      : "INVALID_REQUEST",
    message,
    status,
    { verificationCode: code },
  );
const need = (v: string | null | undefined) => {
  if (!v)
    throw error(
      "STRIPE_RETRIEVAL_FAILURE",
      "Verified Stripe address details are unavailable.",
    );
  return v;
};
const address = (
  v: Stripe.Address | null | undefined,
  recipient: string,
): OrderAddressSnapshot => ({
  recipient,
  line1: need(v?.line1),
  ...(v?.line2 ? { line2: v.line2 } : {}),
  city: need(v?.city),
  region: need(v?.state),
  postalCode: need(v?.postal_code),
  countryCode: need(v?.country).toUpperCase(),
});
export function createStripeCheckoutVerificationService(
  config: () => { secretKey: string },
  database: CheckoutIntentReader,
  stripeFactory: (key: string) => Client = stripeServerClient,
) {
  return {
    async retrieveVerifiedCheckout(
      id: string,
      ctx: {
        stripeEventId?: string;
        eventType?: "checkout.session.completed";
        providerCreatedAt?: Date;
        expectedSessionId?: string;
      } = {},
    ): Promise<VerifiedCheckoutFacts> {
      if (ctx.expectedSessionId && ctx.expectedSessionId !== id)
        throw error("SESSION_INTENT_MISMATCH", "Session mismatch", 400);
      let s: Stripe.Checkout.Session;
      try {
        s = await stripeFactory(config().secretKey).checkout.sessions.retrieve(
          id,
          { expand: ["payment_intent.payment_method"] },
        );
      } catch {
        throw error(
          "UNKNOWN_SESSION",
          "Stripe Checkout Session could not be retrieved.",
        );
      }
      if (
        s.id !== id ||
        s.livemode ||
        s.mode !== "payment" ||
        s.payment_status !== "paid"
      )
        throw error(
          s.id !== id ? "SESSION_INTENT_MISMATCH" : "NOT_PAID",
          "Stripe payment has not been verified as paid.",
          400,
        );
      const m = {
        checkoutIntentId: need(s.metadata?.checkoutIntentId),
        snapshotHash: need(s.metadata?.snapshotHash),
        correlationId: need(s.metadata?.correlationId),
      };
      const intent = await database.checkoutIntent.findUnique({
        where: { id: m.checkoutIntentId },
        select: {
          id: true,
          snapshot: true,
          snapshotHash: true,
          cartId: true,
          cartRevision: true,
          currency: true,
          correlationId: true,
          stripeCheckoutSessionId: true,
        },
      });
      if (!intent)
        throw error(
          "CHECKOUT_INTENT_NOT_FOUND",
          "Checkout intent could not be resolved.",
          400,
        );
      const auth = parseAuthorizedCheckoutSnapshot(intent.snapshot);
      if (
        intent.stripeCheckoutSessionId &&
        intent.stripeCheckoutSessionId !== s.id
      )
        throw error("SESSION_INTENT_MISMATCH", "Session mismatch", 400);
      if (
        m.snapshotHash !== intent.snapshotHash ||
        hashAuthorizedCheckoutSnapshot(auth) !== intent.snapshotHash
      )
        throw error(
          "SNAPSHOT_HASH_MISMATCH",
          "Checkout authorization mismatch",
          400,
        );
      if (m.correlationId !== intent.correlationId)
        throw error("CORRELATION_MISMATCH", "Correlation mismatch", 400);
      if (s.currency !== "usd" || intent.currency !== auth.currency)
        throw error("CURRENCY_MISMATCH", "Currency mismatch");
      const stripe = stripeFactory(config().secretKey),
        pi =
          typeof s.payment_intent === "string"
            ? await stripe.paymentIntents.retrieve(s.payment_intent, {
                expand: ["payment_method"],
              })
            : s.payment_intent;
      if (!pi || typeof pi === "string")
        throw error("STRIPE_RETRIEVAL_FAILURE", "Payment intent unavailable");
      const pm =
        typeof pi.payment_method === "string"
          ? await stripe.paymentMethods.retrieve(pi.payment_method)
          : pi.payment_method;
      if (!pm)
        throw error("STRIPE_RETRIEVAL_FAILURE", "Payment method unavailable");
      const subtotal = s.amount_subtotal,
        discount = s.total_details?.amount_discount ?? 0,
        shipping = s.total_details?.amount_shipping ?? 0,
        tax = s.total_details?.amount_tax ?? 0,
        total = s.amount_total;
      if (
        subtotal === null ||
        total === null ||
        subtotal !== auth.merchandiseSubtotalCents ||
        checkedAdd(checkedAdd(subtotal - discount, shipping), tax) !== total
      )
        throw error(
          "AMOUNT_MISMATCH",
          "Verified Stripe amounts do not match checkout authorization",
        );
      const email = need(s.customer_details?.email ?? s.customer_email),
        name = s.customer_details?.name ?? pm.billing_details.name ?? email,
        phone = s.customer_details?.phone ?? undefined,
        shippingAddress = address(
          s.collected_information?.shipping_details?.address ??
            pi.shipping?.address,
          s.collected_information?.shipping_details?.name ??
            pi.shipping?.name ??
            name,
        ),
        billingAddress = address(
          pm.billing_details.address,
          pm.billing_details.name ?? name,
        ),
        shippingRate = s.shipping_cost?.shipping_rate,
        shippingOption = shippingRate
          ? typeof shippingRate === "string"
            ? { id: shippingRate, name: null }
            : { id: shippingRate.id, name: shippingRate.display_name }
          : undefined;
      if (database.checkoutIntent.update)
        await database.checkoutIntent.update({
          where: { id: intent.id },
          data: {
            stripeCollectedSnapshot: stripeCollectedCheckoutSnapshot({
              email,
              name: name || null,
              phone: phone ?? null,
              stripeCustomerId:
                typeof s.customer === "string" ? s.customer : null,
              shippingAddress,
              billingAddress,
              collectedAt: new Date().toISOString(),
            }),
          },
        });
      return {
        checkoutIntentId: intent.id,
        customerId: auth.customerId,
        cartId: intent.cartId,
        cartRevision: intent.cartRevision,
        snapshotHash: intent.snapshotHash,
        correlationId: intent.correlationId,
        ...(ctx.stripeEventId ? { stripeEventId: ctx.stripeEventId } : {}),
        stripeCheckoutSessionId: s.id,
        stripePaymentIntentId: pi.id,
        eventType: ctx.eventType ?? "checkout.session.completed",
        paymentStatus: "paid",
        currency: "USD",
        customer: { email, name, ...(phone ? { phone } : {}) },
        shippingAddress,
        billingAddress,
        ...(shippingOption ? { shippingOption } : {}),
        items: [],
        merchandiseSubtotalCents: subtotal,
        subtotalCents: subtotal,
        discountCents: discount,
        shippingCents: shipping,
        taxCents: tax,
        totalCents: total,
        paidAt:
          ctx.providerCreatedAt ?? new Date((pi.created ?? s.created) * 1000),
        providerCreatedAt: ctx.providerCreatedAt ?? new Date(s.created * 1000),
        intentMetadata: m,
      };
    },
  };
}
