import { checkoutPricingMode } from "../config.ts";
import { CheckoutError } from "../errors.ts";
import { developmentDiscountProvider, developmentShippingProvider, developmentTaxProvider, isDevelopmentProvider } from "./development-adapters.ts";
import type { CheckoutProviderRegistry, PricingProviders, ProductionProviderRegistry } from "./contracts.ts";

export function createProviderRegistry(input: { mode?: string; nodeEnv?: string; productionProviders?: PricingProviders } = {}): CheckoutProviderRegistry {
  const mode = checkoutPricingMode(input.mode ?? process.env.CHECKOUT_PRICING_MODE, input.nodeEnv ?? process.env.NODE_ENV);
  if (mode === "development") return { mode: "development", kind: "development", paymentReady: false, providers: { discountProvider: developmentDiscountProvider, shippingProvider: developmentShippingProvider, taxProvider: developmentTaxProvider } };
  if (!input.productionProviders) throw new CheckoutError("PROVIDER_UNAVAILABLE", "Checkout pricing providers are unavailable.", 503);
  if (Object.values(input.productionProviders).some((provider) => isDevelopmentProvider(provider))) throw new CheckoutError("PROVIDER_UNAVAILABLE", "Development pricing providers cannot be used in production.", 503);
  return { mode: "production", kind: "production", paymentReady: true, providers: input.productionProviders };
}
export function assertProductionRegistry(registry: CheckoutProviderRegistry): ProductionProviderRegistry {
  if (registry.kind !== "production" || registry.mode !== "production" || registry.paymentReady !== true) throw new CheckoutError("PROVIDER_UNAVAILABLE", "A preview checkout session cannot be used for payment.", 503);
  return registry;
}
