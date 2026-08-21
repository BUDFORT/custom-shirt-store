import "server-only";
import type Stripe from "stripe";
import { checkedAdd, checkedMultiply } from "../../checkout/pricing/money.ts";
import type { PendingStripeTaxSnapshot } from "../../tax/v1-policy.ts";
import { StripePaymentError } from "./errors.ts";
import type { StripeCheckoutInput } from "./types.ts";

/**
 * Server-only parameter projection for the future payment-capable Tax V1 path.
 * The sandbox gateway deliberately does not call this projection.
 */
export function projectStripeTaxV1Checkout(input: StripeCheckoutInput, tax: PendingStripeTaxSnapshot) {
  if (input.currency !== "usd" || input.discountCents !== 0 || input.taxCents !== 0 || tax.lines.length !== input.items.length) {
    throw new StripePaymentError("PRICING_UNAVAILABLE", "Tax checkout pricing is unavailable.", 503);
  }
  const taxByVariant = new Map(tax.lines.map((line) => [`${line.productId}:${line.variantId}`, line]));
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = input.items.map((item) => {
    const line = taxByVariant.get(`${item.productId}:${item.variantId}`);
    if (!line || line.quantity !== item.quantity || line.unitPriceCents !== item.unitAmountCents || line.lineSubtotalCents !== checkedMultiply(item.unitAmountCents, item.quantity)) {
      throw new StripePaymentError("PRICING_UNAVAILABLE", "Tax checkout pricing is unavailable.", 503);
    }
    return {
      quantity: item.quantity,
      price_data: {
        currency: input.currency,
        unit_amount: item.unitAmountCents,
        tax_behavior: "exclusive",
        product_data: {
          name: item.productName,
          description: item.variantDescription,
          tax_code: line.stripeTaxCode,
          metadata: { productId: item.productId, variantId: item.variantId, sku: item.sku, ...(item.designId ? { designId: item.designId } : {}) },
        },
      },
    };
  });
  const subtotal = lineItems.reduce((sum, line) => checkedAdd(sum, checkedMultiply((line.price_data?.unit_amount ?? 0) as number, line.quantity ?? 0)), 0);
  if (subtotal !== input.subtotalCents || subtotal !== tax.merchandiseSubtotalCents || tax.shippingCents !== input.shippingCents) {
    throw new StripePaymentError("PRICING_UNAVAILABLE", "Tax checkout pricing is unavailable.", 503);
  }
  return Object.freeze({
    lineItems,
    automaticTax: { enabled: true as const },
    shippingRate: {
      type: "fixed_amount" as const,
      fixed_amount: { amount: input.shippingCents, currency: input.currency },
      display_name: input.shippingCents === 0 ? "USPS Ground Advantage - free" : "USPS Ground Advantage",
      tax_behavior: "exclusive" as const,
      tax_code: "txcd_92010001",
    },
  });
}
