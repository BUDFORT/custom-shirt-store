import { CheckoutError } from "../errors.ts";
import type { DiscountProvider, ShippingProvider, TaxProvider } from "./contracts.ts";
import { usd } from "./money.ts";

export const DEVELOPMENT_SHIPPING_SERVICE_ID = "development-standard";
export const DEVELOPMENT_FREE_SHIPPING_THRESHOLD_CENTS = 10_000;
export const DEVELOPMENT_FLAT_RATE_CENTS = 800;

export const developmentDiscountProvider: DiscountProvider = {
  async calculateDiscounts({ codes }) {
    if (codes.length) throw new CheckoutError("DISCOUNT_UNSUPPORTED", "Discount codes are not supported in development preview mode.", 422);
    return { lines: [], total: usd(0) };
  },
};
export const developmentShippingProvider: ShippingProvider = {
  async quoteShipping({ shippingAddress, requestedServiceId, merchandiseSubtotal, discountTotal }) {
    if (shippingAddress.countryCode !== "US") throw new CheckoutError("ADDRESS_UNSUPPORTED", "Development shipping supports US addresses only.", 422);
    if (requestedServiceId && requestedServiceId !== DEVELOPMENT_SHIPPING_SERVICE_ID) throw new CheckoutError("SHIPPING_UNAVAILABLE", "The requested shipping service is unavailable.", 422);
    const discounted = merchandiseSubtotal.amountCents - discountTotal.amountCents;
    const free = discounted >= DEVELOPMENT_FREE_SHIPPING_THRESHOLD_CENTS;
    return { serviceId: DEVELOPMENT_SHIPPING_SERVICE_ID, serviceName: free ? "Development Standard — Free over $100" : "Development Standard — $8 flat rate", amount: usd(free ? 0 : DEVELOPMENT_FLAT_RATE_CENTS) };
  },
};
export const developmentTaxProvider: TaxProvider = { async calculateTax() { return { status: "NOT_REQUIRED", lines: [], total: usd(0) }; } };

const developmentProviders = new WeakSet<object>([developmentDiscountProvider, developmentShippingProvider, developmentTaxProvider]);
export function isDevelopmentProvider(provider: object) { return developmentProviders.has(provider); }
