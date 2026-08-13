import { CheckoutError } from "../errors.ts";
import type { DiscountProvider, ShippingProvider, TaxProvider } from "./contracts.ts";
import { usd } from "./money.ts";
import { quoteShippingV1 } from "../../shipping/v1-policy.ts";

export const developmentDiscountProvider: DiscountProvider = { async calculateDiscounts({ codes }) { if (codes.length) throw new CheckoutError("DISCOUNT_UNSUPPORTED", "Discount codes are not supported in development preview mode.", 422); return { lines: [], total: usd(0) }; } };
export const developmentShippingProvider: ShippingProvider = { async quoteShipping(input) { return quoteShippingV1({ shippingAddress: input.shippingAddress, items: input.items, requestedServiceId: input.requestedServiceId, merchandiseSubtotalCents: input.merchandiseSubtotal.amountCents, discountCents: input.discountTotal.amountCents }).summary; } };
export const developmentTaxProvider: TaxProvider = { async calculateTax() { return { status: "NOT_REQUIRED", lines: [], total: usd(0) }; } };
const developmentProviders = new WeakSet<object>([developmentDiscountProvider, developmentShippingProvider, developmentTaxProvider]);
export function isDevelopmentProvider(provider: object) { return developmentProviders.has(provider); }
