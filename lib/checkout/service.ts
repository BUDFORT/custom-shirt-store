import { CheckoutError } from "./errors.ts";
import { parsePrepareCheckout } from "./request.ts";
import type { CheckoutCartValidation } from "./cart-validator.ts";
import { calculatePricing } from "./pricing/service.ts";
import { createOrderDraft } from "./order-draft.ts";
import { createCheckoutSession } from "./session.ts";
import type { CheckoutProviderRegistry } from "./pricing/contracts.ts";
import type { CheckoutAddressDto, CheckoutSessionDto, PrepareCheckoutRequest } from "./types.ts";
import { normalizeShippingDestination } from "../shipping/v1-policy.ts";

export type CheckoutFoundationDependencies = {
  enabled: () => boolean;
  registry: () => CheckoutProviderRegistry;
  validateCart: (items: PrepareCheckoutRequest["cart"]["items"],context?:{ownerKeyHash?:string}) => Promise<CheckoutCartValidation>;
  now?: () => Date;
};
export function createCheckoutFoundationService(dependencies: CheckoutFoundationDependencies) {
  const now = dependencies.now ?? (() => new Date());
  return { async prepare(raw: unknown,context?:{ownerKeyHash?:string;customerId?:string|null}): Promise<CheckoutSessionDto> {
    if (!dependencies.enabled()) throw new CheckoutError("CHECKOUT_DISABLED", "Checkout preparation is temporarily unavailable.", 503);
    const input = parsePrepareCheckout(raw);
    const registry = dependencies.registry();
    const validated = await dependencies.validateCart(input.cart.items,context);
    if (validated.corrections.length) throw new CheckoutError("CART_CORRECTIONS_REQUIRED", "Review cart updates before trying checkout again.", 409, validated.corrections);
    const shippingAddress=normalizeShippingDestination(input.shippingAddress);
    const billingAddress: CheckoutAddressDto = input.billingAddress.sameAsShipping ? { ...shippingAddress } : { ...input.billingAddress.address };
    const pricing = await calculatePricing({ registry, customer: input.customer, shippingAddress, billingAddress, items: validated.items, discountCodes: input.discountCodes, requestedShippingServiceId: input.shippingSelection?.serviceId });
    const current = now();
    const draft = createOrderDraft({ cartId: input.cart.cartId, cartRevision: input.cart.cartRevision, customer: input.customer, shippingAddress, billingAddress, items: validated.items, pricing, validatedAt: validated.validatedAt, now: current, ...(context?.customerId ? { customerId: context.customerId } : {}) });
    return createCheckoutSession({ registry, draft, validatedAt: validated.validatedAt, now: current });
  } };
}
