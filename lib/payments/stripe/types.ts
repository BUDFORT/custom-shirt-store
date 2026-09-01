import type {
  BillingAddressInput,
  CheckoutAddressDto,
  CheckoutCartItemDto,
  CheckoutCorrectionDto,
  CheckoutCustomerDto,
  OrderDraftDto,
  PricingSummaryDto,
} from "../../checkout/types.ts";
import type { ValidatedDesign } from "../../designs/types.ts";
import type { AuthorizedCheckoutSnapshot } from "./checkout-intent.ts";
export type StripeSandboxRequest = {
  customer: CheckoutCustomerDto;
  shippingAddress: CheckoutAddressDto;
  billingAddress: BillingAddressInput;
  cart: {
    cartId: string;
    cartRevision: number;
    items: Array<{
      lineId: string;
      variantId: string;
      designId?: string;
      quantity: number;
    }>;
  };
  discountCodes: string[];
  shippingSelection?: { serviceId: string };
};
export type StripeCheckoutInput = {
  correlationId: string;
  currency: "usd";
  customerEmail: string;
  shippingAddress: CheckoutAddressDto;
  items: Array<{
    productId: string;
    variantId: string;
    designId?: string;
    sku: string;
    productName: string;
    variantDescription: string;
    quantity: number;
    unitAmountCents: number;
  }>;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
};
export type EmbeddedCheckoutInput = {
  currency: "usd";
  items: StripeCheckoutInput["items"];
  customer?: { id: string; email: string; stripeCustomerId?: string | null };
};
export type StripeGateway = {
  createCheckout(
    input: StripeCheckoutInput,
    options: {
      idempotencyKey: string;
      siteUrl: string;
      checkoutIntent: {
        id: string;
        snapshotHash: string;
        snapshotVersion: number;
        correlationId: string;
      };
    },
  ): Promise<{ id: string; url: string | null; expiresAt: Date | null }>;
};
export type EmbeddedStripeGateway = StripeGateway & {
  createEmbeddedCheckout(
    input: EmbeddedCheckoutInput,
    options: {
      idempotencyKey: string;
      siteUrl: string;
      checkoutIntent: {
        id: string;
        snapshotHash: string;
        snapshotVersion: number;
        correlationId: string;
      };
    },
  ): Promise<{ id: string; clientSecret: string; expiresAt: Date | null }>;
};
export type StripeSandboxConfig = {
  enabled: true;
  mode: "sandbox";
  secretKey: string;
  siteUrl: string;
  shippingRateIds: readonly string[];
};
export type StripeCartValidation = {
  items: CheckoutCartItemDto[];
  corrections: CheckoutCorrectionDto[];
  validatedAt: string;
};
export type CheckoutIntentRepository = {
  create(input: {
    id: string;
    correlationId: string;
    idempotencyKeyHash: string;
    snapshotHash: string;
    snapshot: AuthorizedCheckoutSnapshot;
    expiresAt: Date;
    customerId?: string | null;
    cartId?: string | null;
    cartRevision?: number | null;
  }): Promise<{ id: string }>;
  findByCartRevision?(
    cartId: string,
    cartRevision: number,
  ): Promise<
    Array<{
      id: string;
      status: string;
      stripeCheckoutSessionId: string | null;
      createdAt: Date;
    }>
  >;
  linkSession(
    id: string,
    sessionId: string,
    sessionExpiresAt?: Date | null,
  ): Promise<void>;
  markSessionCreated?(input: {
    id: string;
    stripeCheckoutSessionId: string;
    stripeCheckoutSessionExpiresAt: Date | null;
  }): Promise<void>;
  markPaymentReceived?(id: string): Promise<void>;
  markOrderCreated?(id: string): Promise<void>;
  markReviewRequired?(id: string): Promise<void>;
  markSessionCreationFailed(id: string): Promise<unknown>;
};
export type StripePaymentDependencies = {
  config: () => StripeSandboxConfig;
  validateCart: (
    items: StripeSandboxRequest["cart"]["items"],
    context?: { ownerKeyHash?: string },
  ) => Promise<StripeCartValidation>;
  loadDesigns: (
    ids: string[],
    ownerKeyHash?: string,
  ) => Promise<Map<string, ValidatedDesign>>;
  gateway: StripeGateway;
  intentRepository: CheckoutIntentRepository;
  now?: () => Date;
};
export type StripeSandboxPricing = {
  pricing: PricingSummaryDto;
  notice: string;
};
export type StripeDraftProjection = {
  draft: OrderDraftDto;
  stripeInput: StripeCheckoutInput;
};
