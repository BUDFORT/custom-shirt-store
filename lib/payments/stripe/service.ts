import { createOrderDraft } from "../../checkout/order-draft.ts";
import type { CheckoutAddressDto } from "../../checkout/types.ts";
import { normalizeShippingDestination } from "../../shipping/v1-policy.ts";
import {
  buildAuthorizedCheckoutSnapshot,
  CHECKOUT_INTENT_TTL_MS,
  hashAuthorizedCheckoutSnapshot,
  newCheckoutIntentIdentity,
} from "./checkout-intent.ts";
import { parseStripeSandboxRequest } from "./request.ts";
import { calculateStripeSandboxPricing } from "./sandbox-pricing.ts";
import { projectStripeCheckout } from "./projection.ts";
import { StripePaymentError, sanitizedStripePaymentError } from "./errors.ts";
import type { StripePaymentDependencies } from "./types.ts";
import type { EmbeddedStripeGateway } from "./types.ts";
import { taxV1Enabled } from "../../tax/v1-policy.ts";
import { parseEmbeddedCheckoutRequest } from "./embedded-request.ts";
export function createStripePaymentService(
  dependencies: StripePaymentDependencies,
) {
  return {
    async create(
      raw: unknown,
      context?: {
        ownerKeyHash?: string;
        customerId?: string | null;
        customerEmail?: string;
        stripeCustomerId?: string | null;
      },
    ) {
      const input = parseStripeSandboxRequest(raw),
        config = dependencies.config(),
        now = dependencies.now?.() ?? new Date();
      try {
        if (taxV1Enabled())
          throw new StripePaymentError(
            "PRICING_UNAVAILABLE",
            "Tax-enabled checkout is temporarily unavailable.",
            503,
          );
        const validated = await dependencies.validateCart(
          input.cart.items,
          context,
        );
        if (validated.corrections.length)
          throw new StripePaymentError(
            "CART_CORRECTIONS_REQUIRED",
            "Review cart updates before continuing to Stripe test checkout.",
            409,
            validated.corrections,
          );
        const shippingAddress = normalizeShippingDestination(
            input.shippingAddress,
          ),
          billing: CheckoutAddressDto = input.billingAddress.sameAsShipping
            ? { ...shippingAddress }
            : { ...input.billingAddress.address },
          pricing = calculateStripeSandboxPricing({
            items: validated.items,
            shippingAddress,
            discountCodes: input.discountCodes,
            requestedShippingServiceId: input.shippingSelection?.serviceId,
          }),
          draft = createOrderDraft({
            cartId: input.cart.cartId,
            cartRevision: input.cart.cartRevision,
            customer: input.customer,
            shippingAddress,
            billingAddress: billing,
            items: validated.items,
            pricing,
            validatedAt: validated.validatedAt,
            now,
            ...(context?.customerId ? { customerId: context.customerId } : {}),
          }),
          designIds = validated.items.flatMap((item) =>
            item.designId ? [item.designId] : [],
          ),
          designs = await dependencies.loadDesigns(
            designIds,
            context?.ownerKeyHash,
          ),
          snapshot = buildAuthorizedCheckoutSnapshot({
            cartId: input.cart.cartId,
            cartRevision: input.cart.cartRevision,
            customerId: context?.customerId,
            items: validated.items,
            designs,
            authorizedAt: validated.validatedAt,
          }),
          snapshotHash = hashAuthorizedCheckoutSnapshot(snapshot),
          identity = newCheckoutIntentIdentity(snapshotHash);
        await dependencies.intentRepository.create({
          ...identity,
          snapshotHash,
          snapshot,
          expiresAt: new Date(now.getTime() + CHECKOUT_INTENT_TTL_MS),
        });
        const stripeInput = projectStripeCheckout(
          draft,
          identity.correlationId,
        );
        let result;
        try {
          result = await dependencies.gateway.createCheckout(stripeInput, {
            idempotencyKey: identity.idempotencyKey,
            siteUrl: config.siteUrl,
            checkoutIntent: {
              id: identity.id,
              snapshotHash,
              snapshotVersion: 0,
              correlationId: identity.correlationId,
            },
          });
        } catch (error) {
          await dependencies.intentRepository
            .markSessionCreationFailed(identity.id)
            .catch(() => undefined);
          throw error;
        }
        if (!result.url)
          throw new StripePaymentError(
            "STRIPE_UNAVAILABLE",
            "Stripe test checkout is temporarily unavailable. Please try again.",
            502,
          );
        try {
          await dependencies.intentRepository.linkSession(
            identity.id,
            result.id,
            result.expiresAt,
          );
        } catch {
          console.error(
            "Stripe Session created but checkout-intent linkage is pending.",
            {
              checkoutIntentId: identity.id,
              correlationId: identity.correlationId,
            },
          );
        }
        return { checkoutUrl: result.url };
      } catch (error) {
        throw sanitizedStripePaymentError(error);
      }
    },
  };
}

export function createEmbeddedStripePaymentService(
  dependencies: Omit<StripePaymentDependencies, "gateway"> & {
    gateway: EmbeddedStripeGateway;
  },
) {
  const legacy = createStripePaymentService(dependencies);
  return {
    ...legacy,
    async createEmbedded(
      raw: unknown,
      context?: {
        ownerKeyHash?: string;
        customerId?: string | null;
        customerEmail?: string;
        stripeCustomerId?: string | null;
      },
    ) {
      const input = parseEmbeddedCheckoutRequest(raw),
        config = dependencies.config(),
        now = dependencies.now?.() ?? new Date();
      try {
        if (taxV1Enabled())
          throw new StripePaymentError(
            "PRICING_UNAVAILABLE",
            "Tax-enabled checkout is temporarily unavailable.",
            503,
          );
        const validated = await dependencies.validateCart(
          input.cart.items,
          context,
        );
        if (validated.corrections.length)
          throw new StripePaymentError(
            "CART_CORRECTIONS_REQUIRED",
            "Review cart updates before continuing to Stripe checkout.",
            409,
            validated.corrections,
          );
        const designs = await dependencies.loadDesigns(
            validated.items.flatMap((item) =>
              item.designId ? [item.designId] : [],
            ),
            context?.ownerKeyHash,
          ),
          snapshot = buildAuthorizedCheckoutSnapshot({
            cartId: input.cart.cartId,
            cartRevision: input.cart.cartRevision,
            customerId: context?.customerId,
            items: validated.items,
            designs,
            authorizedAt: validated.validatedAt,
          }),
          snapshotHash = hashAuthorizedCheckoutSnapshot(snapshot),
          identity = newCheckoutIntentIdentity(snapshotHash);
        await dependencies.intentRepository.create({
          ...identity,
          snapshotHash,
          snapshot,
          expiresAt: new Date(now.getTime() + CHECKOUT_INTENT_TTL_MS),
        });
        let result;
        try {
          result = await dependencies.gateway.createEmbeddedCheckout(
            {
              currency: "usd",
              items: snapshot.lines.map((line) => ({
                productId: line.productId,
                variantId: line.productVariantId,
                ...(line.designId ? { designId: line.designId } : {}),
                sku: line.skuSnapshot,
                productName: line.productNameSnapshot,
                variantDescription: line.variantDescriptionSnapshot,
                quantity: line.quantity,
                unitAmountCents: line.unitPriceCents,
              })),
              ...(context?.customerId && context.customerEmail
                ? {
                    customer: {
                      id: context.customerId,
                      email: context.customerEmail,
                      stripeCustomerId: context.stripeCustomerId,
                    },
                  }
                : {}),
            },
            {
              idempotencyKey: identity.idempotencyKey,
              siteUrl: config.siteUrl,
              checkoutIntent: {
                id: identity.id,
                snapshotHash,
                snapshotVersion: 0,
                correlationId: identity.correlationId,
              },
            },
          );
        } catch (error) {
          await dependencies.intentRepository
            .markSessionCreationFailed(identity.id)
            .catch(() => undefined);
          throw error;
        }
        await dependencies.intentRepository.linkSession(
          identity.id,
          result.id,
          result.expiresAt,
        );
        return { clientSecret: result.clientSecret, sessionId: result.id };
      } catch (error) {
        throw sanitizedStripePaymentError(error);
      }
    },
  };
}
