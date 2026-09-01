import { StripePaymentError } from "./errors.ts";
import type { StripeSandboxConfig } from "./types.ts";
type Environment = Readonly<Record<string, string | undefined>>;
export function stripeSandboxConfig(
  env: Environment = process.env,
): StripeSandboxConfig {
  if (env.CHECKOUT_FOUNDATION === "disabled")
    throw new StripePaymentError(
      "PAYMENTS_DISABLED",
      "Stripe test checkout is temporarily unavailable.",
      503,
    );
  if (env.STRIPE_PAYMENTS === "disabled")
    throw new StripePaymentError(
      "PAYMENTS_DISABLED",
      "Stripe test checkout is temporarily unavailable.",
      503,
    );
  if (env.STRIPE_PAYMENTS !== "enabled")
    throw new StripePaymentError(
      "CONFIGURATION_ERROR",
      "Stripe test checkout configuration is unavailable.",
      503,
    );
  if (env.STRIPE_PAYMENT_MODE !== "sandbox")
    throw new StripePaymentError(
      "CONFIGURATION_ERROR",
      "Stripe live payments are not available.",
      503,
    );
  const key = env.STRIPE_SECRET_KEY ?? "";
  if (key.startsWith("sk_live_"))
    throw new StripePaymentError(
      "CONFIGURATION_ERROR",
      "Stripe live payments are not available.",
      503,
    );
  if (!key.startsWith("sk_test_") || key.length < 12)
    throw new StripePaymentError(
      "CONFIGURATION_ERROR",
      "Stripe test checkout configuration is unavailable.",
      503,
    );
  const shippingRateIds = (env.STRIPE_SHIPPING_RATE_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.startsWith("shr_") && id.length > 4);
  if (
    !shippingRateIds.length ||
    new Set(shippingRateIds).size !== shippingRateIds.length
  )
    throw new StripePaymentError(
      "CONFIGURATION_ERROR",
      "Stripe shipping-rate configuration is unavailable.",
      503,
    );
  let site: URL;
  try {
    site = new URL(env.SITE_URL ?? "");
  } catch {
    throw new StripePaymentError(
      "CONFIGURATION_ERROR",
      "Store URL configuration is unavailable.",
      503,
    );
  }
  if (
    !["http:", "https:"].includes(site.protocol) ||
    site.username ||
    site.password ||
    site.search ||
    site.hash ||
    (site.protocol === "http:" &&
      !["localhost", "127.0.0.1"].includes(site.hostname))
  )
    throw new StripePaymentError(
      "CONFIGURATION_ERROR",
      "Store URL configuration is unavailable.",
      503,
    );
  return {
    enabled: true,
    mode: "sandbox",
    secretKey: key,
    siteUrl: site.origin,
    shippingRateIds,
  };
}

export function stripeWebhookConfig(env: Environment = process.env) {
  const sandbox = stripeSandboxConfig(env);
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET ?? "";
  if (!webhookSecret.startsWith("whsec_") || webhookSecret.length < 12)
    throw new StripePaymentError(
      "CONFIGURATION_ERROR",
      "Stripe webhook configuration is unavailable.",
      503,
    );
  return { ...sandbox, webhookSecret };
}
