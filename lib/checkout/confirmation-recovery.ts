import "server-only";
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { StripePaymentError } from "../payments/stripe/errors.ts";
import type { VerifiedStripeCheckout, WebhookResult } from "../payments/stripe/webhook-types.ts";
import type { ConfirmationResult } from "./confirmation.ts";
import { confirmationOrderSelect, findConfirmationOrder, projectConfirmationOrder, projectPurchasedCart } from "./confirmation-server.ts";

type CurrentCustomer = { id: string; email: string } | null;
type CheckoutConfirmationVerifier = { retrieveVerifiedCheckout(sessionId: string): Promise<VerifiedStripeCheckout> };
type CheckoutConfirmationReconciliation = { processVerifiedPayment(input: VerifiedStripeCheckout): Promise<WebhookResult> };
type CheckoutConfirmationDatabase = Pick<PrismaClient, "checkoutIntent" | "order">;
type CheckoutIntentState = Prisma.CheckoutIntentGetPayload<{
  select: {
    id: true;
    status: true;
    customerId: true;
    customerEmail: true;
    cartId: true;
    cartRevision: true;
    snapshot: true;
    paymentRecord: {
      select: {
        status: true;
        order: { select: typeof confirmationOrderSelect };
      };
    };
  };
}>;

const retryable = (error: unknown) => error instanceof StripePaymentError && (error.code === "DATABASE_UNAVAILABLE" || error.code === "STRIPE_UNAVAILABLE" || error.status >= 500);
const verificationCode = (error: unknown) => error instanceof StripePaymentError && error.details && typeof error.details === "object" && "verificationCode" in error.details ? String((error.details as { verificationCode?: unknown }).verificationCode) : null;
const safeVerificationFailure = (error: unknown): ConfirmationResult => {
  const code = verificationCode(error);
  if (code === "NOT_PAID") return { status: "PAYMENT_NOT_CONFIRMED" };
  if (code === "UNKNOWN_SESSION" || code === "CHECKOUT_INTENT_NOT_FOUND" || code === "SESSION_INTENT_MISMATCH" || code === "CORRELATION_MISMATCH" || code === "SNAPSHOT_HASH_MISMATCH" || code === "UNSUPPORTED_SNAPSHOT_VERSION" || code === "AMOUNT_MISMATCH" || code === "CURRENCY_MISMATCH" || code === "TAX_VERIFICATION_FAILURE") return { status: "INVALID_SESSION" };
  return retryable(error) ? { status: "RETRYABLE_ERROR" } : { status: "INVALID_SESSION" };
};

function authorized(customer: CurrentCustomer, verified: VerifiedStripeCheckout, intent: Pick<CheckoutIntentState, "customerId" | "customerEmail">) {
  if (!customer) return true;
  const owner = verified.customerId ?? intent.customerId;
  if (owner) return owner === customer.id;
  return intent.customerEmail === customer.email;
}

function confirmedFromState(intent: CheckoutIntentState): ConfirmationResult | null {
  if (intent.status === "REVIEW_REQUIRED" || ["REVIEW_REQUIRED", "REFUND_REQUIRED"].includes(intent.paymentRecord?.status ?? "")) return { status: "ORDER_REQUIRES_REVIEW" };
  const order = intent.paymentRecord?.order;
  if (!order || (intent.status !== "ORDER_CREATED" && intent.paymentRecord?.status !== "ORDER_CREATED")) return null;
  return {
    status: "ORDER_CONFIRMED",
    order: projectConfirmationOrder(order),
    purchasedCart: projectPurchasedCart(intent),
  };
}

export function createCheckoutConfirmationRecoveryService(input: {
  database: CheckoutConfirmationDatabase;
  verifier: CheckoutConfirmationVerifier;
  reconciliation: CheckoutConfirmationReconciliation;
  currentCustomer: () => Promise<CurrentCustomer>;
}) {
  return {
    async confirm(sessionId: string): Promise<ConfirmationResult> {
      let verified: VerifiedStripeCheckout;
      try {
        verified = await input.verifier.retrieveVerifiedCheckout(sessionId);
      } catch (error) {
        return safeVerificationFailure(error);
      }

      const intent = await input.database.checkoutIntent.findUnique({
        where: { id: verified.checkoutIntentId },
        select: {
          id: true,
          status: true,
          customerId: true,
          customerEmail: true,
          cartId: true,
          cartRevision: true,
          snapshot: true,
          paymentRecord: { select: { status: true, order: { select: confirmationOrderSelect } } },
        },
      });
      const customer = await input.currentCustomer();
      if (!intent || !authorized(customer, verified, intent)) return { status: "INVALID_SESSION" };

      const existing = confirmedFromState(intent);
      if (existing) return existing;
      if (intent.status === "EXPIRED" || intent.status === "CANCELLED") return { status: "ORDER_REQUIRES_REVIEW" };

      try {
        const result = await input.reconciliation.processVerifiedPayment(verified);
        if (result.status === "review_required") return { status: "ORDER_REQUIRES_REVIEW" };
        if (!("orderId" in result) || !result.orderId) return { status: "RETRYABLE_ERROR" };
        const order = await findConfirmationOrder(input.database, result.orderId);
        if (!order) return { status: "RETRYABLE_ERROR" };
        return {
          status: "ORDER_CONFIRMED",
          order,
          purchasedCart: projectPurchasedCart(intent),
        };
      } catch (error) {
        console.error(JSON.stringify({ eventName: "checkout_confirmation_recovery_failure", stripeCheckoutSessionId: verified.stripeCheckoutSessionId, checkoutIntentId: verified.checkoutIntentId, errorName: error instanceof Error ? error.name : undefined, errorMessage: error instanceof Error ? error.message : undefined }));
        return { status: "RETRYABLE_ERROR" };
      }
    },
  };
}
