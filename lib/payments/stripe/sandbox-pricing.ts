import { checkedAdd, usd } from "../../checkout/pricing/money.ts";
import type { CheckoutAddressDto, CheckoutCartItemDto, PricingSummaryDto } from "../../checkout/types.ts";
import { CheckoutError } from "../../checkout/errors.ts";
import { quoteShippingV1 } from "../../shipping/v1-policy.ts";
import { StripePaymentError } from "./errors.ts";

export function calculateStripeSandboxPricing(input: { items: CheckoutCartItemDto[]; shippingAddress: CheckoutAddressDto; discountCodes: string[]; requestedShippingServiceId?: string }): PricingSummaryDto {
  if (input.discountCodes.length) throw new StripePaymentError("DISCOUNT_UNSUPPORTED", "Discount codes are not supported in Stripe sandbox checkout.", 422);
  const subtotal = input.items.reduce((sum, item) => checkedAdd(sum, item.lineSubtotal.amountCents), 0);
  try {
    const shipping = quoteShippingV1({ shippingAddress: input.shippingAddress, items: input.items, requestedServiceId: input.requestedShippingServiceId, merchandiseSubtotalCents: subtotal, discountCents: 0 }).summary;
    return { subtotal: usd(subtotal), discounts: { lines: [], total: usd(0) }, shipping, tax: { status: "NOT_REQUIRED", lines: [], total: usd(0) }, total: usd(checkedAdd(subtotal, shipping.amount.amountCents)) };
  } catch (error) { if (error instanceof CheckoutError) throw new StripePaymentError("SHIPPING_UNAVAILABLE", error.message, error.status); throw error; }
}
