import "server-only";
import type Stripe from "stripe";
import { checkedAdd, checkedMultiply } from "../../checkout/pricing/money.ts";
import { hashCheckoutIntentSnapshot, parseCheckoutIntentSnapshot, type CheckoutIntentSnapshot } from "./checkout-intent.ts";
import { stripeServerClient } from "./client.server.ts";
import { StripePaymentError } from "./errors.ts";
import type { OrderAddressSnapshot, VerifiedStripeCheckout, VerifiedStripeLine } from "./webhook-types.ts";

type StripeCheckoutVerificationConfig = { secretKey: string };
type CheckoutIntentRecord = {
  id: string;
  status: string;
  snapshotVersion: number;
  snapshot: unknown;
  snapshotHash: string;
  cartId: string | null;
  cartRevision: number | null;
  customerId: string | null;
  customerEmail: string;
  currency: string;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  correlationId: string;
  stripeCheckoutSessionId: string | null;
};
export type CheckoutIntentReader = {
  checkoutIntent: {
    findUnique(args: { where: { id: string }; select: Record<string, boolean> }): Promise<CheckoutIntentRecord | null>;
  };
};
type StripeCheckoutVerificationStripeClient = {
  checkout: {
    sessions: {
      retrieve(id: string, params?: Stripe.Checkout.SessionRetrieveParams): Promise<Stripe.Checkout.Session>;
      listLineItems(id: string, params?: Stripe.Checkout.SessionListLineItemsParams): Promise<{ data: Stripe.LineItem[] }>;
    };
  };
  paymentIntents: { retrieve(id: string, params?: Stripe.PaymentIntentRetrieveParams): Promise<Stripe.PaymentIntent> };
  paymentMethods: { retrieve(id: string): Promise<Stripe.PaymentMethod> };
};
type StripeCheckoutVerificationContext = {
  stripeEventId?: string;
  eventType?: "checkout.session.completed";
  providerCreatedAt?: Date;
  expectedSessionId?: string;
};
type VerificationCode =
  | "UNKNOWN_SESSION"
  | "CHECKOUT_INTENT_NOT_FOUND"
  | "SESSION_INTENT_MISMATCH"
  | "UNSUPPORTED_SNAPSHOT_VERSION"
  | "SNAPSHOT_HASH_MISMATCH"
  | "CORRELATION_MISMATCH"
  | "NOT_PAID"
  | "AMOUNT_MISMATCH"
  | "CURRENCY_MISMATCH"
  | "TAX_VERIFICATION_FAILURE"
  | "STRIPE_RETRIEVAL_FAILURE";

const verificationError = (code: VerificationCode, message: string, status = 503) =>
  new StripePaymentError(code === "AMOUNT_MISMATCH" || code === "CURRENCY_MISMATCH" || code === "TAX_VERIFICATION_FAILURE" || code === "SNAPSHOT_HASH_MISMATCH" || code === "UNSUPPORTED_SNAPSHOT_VERSION" ? "PRICING_UNAVAILABLE" : code === "CHECKOUT_INTENT_NOT_FOUND" || code === "SESSION_INTENT_MISMATCH" || code === "CORRELATION_MISMATCH" ? "INVALID_REQUEST" : "STRIPE_UNAVAILABLE", message, status, { verificationCode: code });
const required = (value: string | null | undefined, message: string) => {
  if (!value) throw verificationError("STRIPE_RETRIEVAL_FAILURE", message);
  return value;
};
const address = (value: Stripe.Address | null | undefined, recipient: string): OrderAddressSnapshot => {
  if (!value) throw verificationError("STRIPE_RETRIEVAL_FAILURE", "Verified Stripe address details are unavailable.");
  return {
    recipient,
    line1: required(value.line1, "Verified Stripe address details are unavailable."),
    ...(value.line2 ? { line2: value.line2 } : {}),
    city: required(value.city, "Verified Stripe address details are unavailable."),
    region: required(value.state, "Verified Stripe address details are unavailable."),
    postalCode: required(value.postal_code, "Verified Stripe address details are unavailable."),
    countryCode: required(value.country, "Verified Stripe address details are unavailable.").toUpperCase(),
  };
};
const snapshotCustomerName = (snapshot: CheckoutIntentSnapshot) => `${snapshot.customer.firstName} ${snapshot.customer.lastName}`.trim() || snapshot.customer.email;
const snapshotCustomerId = (snapshot: CheckoutIntentSnapshot) => "customerId" in snapshot ? snapshot.customerId ?? null : null;
const snapshotCartId = (snapshot: CheckoutIntentSnapshot) => "cartId" in snapshot ? snapshot.cartId : null;
const snapshotCartRevision = (snapshot: CheckoutIntentSnapshot) => "cartRevision" in snapshot ? snapshot.cartRevision : null;
const snapshotLine = (line: CheckoutIntentSnapshot["items"][number]): VerifiedStripeLine => ({
  ...("lineId" in line ? { lineId: line.lineId } : {}),
  productId: line.productId,
  variantId: line.variantId,
  ...(line.designId ? { designId: line.designId } : {}),
  sku: line.sku,
  productName: line.productName,
  variantDescription: line.variantDescription,
  unitPriceCents: line.unitPriceCents,
  quantity: line.quantity,
  lineTotalCents: line.lineTotalCents,
});
const sortedLines = (items: Array<{ productId: string; variantId: string; designId?: string; sku: string; quantity: number; unitPriceCents: number; lineTotalCents: number }>) =>
  items.map((item) => ({ productId: item.productId, variantId: item.variantId, designId: item.designId ?? null, sku: item.sku, quantity: item.quantity, unitPriceCents: item.unitPriceCents, lineTotalCents: item.lineTotalCents })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

function parseMetadata(session: Stripe.Checkout.Session) {
  const snapshotVersion = Number(session.metadata?.snapshotVersion);
  if (!Number.isInteger(snapshotVersion)) throw verificationError("UNSUPPORTED_SNAPSHOT_VERSION", "Verified Stripe snapshot version is unavailable.");
  return {
    checkoutIntentId: required(session.metadata?.checkoutIntentId, "Verified Stripe checkout intent identity is unavailable."),
    snapshotHash: required(session.metadata?.snapshotHash, "Verified Stripe snapshot hash is unavailable."),
    snapshotVersion,
    correlationId: required(session.metadata?.correlationId, "Verified Stripe correlation identity is unavailable."),
  };
}

function verifyIntentBinding(intent: CheckoutIntentRecord, session: Stripe.Checkout.Session, metadata: ReturnType<typeof parseMetadata>, snapshot: CheckoutIntentSnapshot) {
  if (intent.stripeCheckoutSessionId && intent.stripeCheckoutSessionId !== session.id) throw verificationError("SESSION_INTENT_MISMATCH", "Stripe Checkout Session does not match checkout intent.", 400);
  if (intent.snapshotVersion !== metadata.snapshotVersion || snapshot.schemaVersion !== metadata.snapshotVersion) throw verificationError("UNSUPPORTED_SNAPSHOT_VERSION", "Stripe Checkout snapshot version is not supported.");
  if (metadata.snapshotHash !== intent.snapshotHash || hashCheckoutIntentSnapshot(snapshot) !== intent.snapshotHash) throw verificationError("SNAPSHOT_HASH_MISMATCH", "Stripe Checkout snapshot hash does not match.");
  if (metadata.correlationId !== intent.correlationId) throw verificationError("CORRELATION_MISMATCH", "Stripe Checkout correlation identity does not match.", 400);
  const p = snapshot.pricing;
  if (intent.currency !== p.currency) throw verificationError("CURRENCY_MISMATCH", "Checkout intent currency does not match its snapshot.");
  if (intent.subtotalCents !== p.subtotalCents || intent.discountCents !== p.discountCents || intent.shippingCents !== p.shippingCents || intent.taxCents !== p.taxCents || intent.totalCents !== p.totalCents) {
    throw verificationError("AMOUNT_MISMATCH", "Checkout intent totals do not match its snapshot.");
  }
}

function verifyStripeLines(lines: Stripe.LineItem[], snapshot: CheckoutIntentSnapshot) {
  if (!lines.length) throw verificationError("STRIPE_RETRIEVAL_FAILURE", "Verified Stripe line items are unavailable.");
  const stripeLines = lines.map((line) => {
    const price = line.price;
    if (!price || price.unit_amount === null || !line.quantity) throw verificationError("STRIPE_RETRIEVAL_FAILURE", "Verified Stripe line items are invalid.");
    const product = typeof price.product === "string" ? null : price.product;
    if (!product || product.deleted) throw verificationError("STRIPE_RETRIEVAL_FAILURE", "Verified Stripe product details are unavailable.");
    return {
      productId: required(product.metadata.productId, "Verified Stripe product identity is unavailable."),
      variantId: required(product.metadata.variantId, "Verified Stripe variant identity is unavailable."),
      ...(product.metadata.designId ? { designId: product.metadata.designId } : {}),
      sku: required(product.metadata.sku, "Verified Stripe SKU is unavailable."),
      unitPriceCents: price.unit_amount,
      quantity: line.quantity,
      lineTotalCents: checkedMultiply(price.unit_amount, line.quantity),
    };
  });
  if (JSON.stringify(sortedLines(stripeLines)) !== JSON.stringify(sortedLines(snapshot.items))) throw verificationError("SNAPSHOT_HASH_MISMATCH", "Verified Stripe line items do not match checkout intent.");
}

function verifyTotals(session: Stripe.Checkout.Session, snapshot: CheckoutIntentSnapshot, lines: Stripe.LineItem[]) {
  const p = snapshot.pricing;
  if (session.currency !== "usd") throw verificationError("CURRENCY_MISMATCH", "Verified Stripe currency does not match checkout intent.");
  if (p.currency !== "USD") throw verificationError("CURRENCY_MISMATCH", "Checkout intent currency is not supported.");
  const subtotal = snapshot.items.reduce((sum, item) => checkedAdd(sum, item.lineTotalCents), 0);
  const amountSubtotal = session.amount_subtotal ?? subtotal;
  const discount = session.total_details?.amount_discount ?? 0;
  const shipping = session.total_details?.amount_shipping ?? 0;
  const tax = session.total_details?.amount_tax ?? 0;
  if (session.amount_total === null || subtotal !== p.subtotalCents || amountSubtotal !== p.subtotalCents || discount !== p.discountCents || shipping !== p.shippingCents || tax !== p.taxCents || session.amount_total !== p.totalCents || checkedAdd(checkedAdd(p.subtotalCents - p.discountCents, p.shippingCents), p.taxCents) !== session.amount_total) {
    throw verificationError("AMOUNT_MISMATCH", "Verified Stripe totals do not match checkout intent.");
  }
  const taxEnabled = session.automatic_tax?.enabled === true;
  if (!taxEnabled && tax !== 0) throw verificationError("TAX_VERIFICATION_FAILURE", "Unexpected Stripe automatic tax was present.");
  const shippingTax = session.shipping_cost?.amount_tax ?? 0;
  const taxResult = taxEnabled ? {
    provider: "stripe-tax" as const,
    providerResultIdentity: session.id,
    totalTaxCents: tax,
    shippingTaxCents: shippingTax,
    lineTaxes: lines.map((line, index) => {
      const price = line.price;
      const product = price && typeof price.product !== "string" ? price.product : null;
      const item = snapshot.items[index];
      if (!product || product.deleted || !product.tax_code || !item) throw verificationError("TAX_VERIFICATION_FAILURE", "Verified Stripe tax details are unavailable.");
      return { productId: item.productId, variantId: item.variantId, stripeTaxCode: String(product.tax_code), taxCents: line.amount_tax };
    }),
  } : undefined;
  if (taxEnabled && "tax" in snapshot && snapshot.tax !== undefined) {
    const expected = snapshot.tax;
    if (!taxResult || taxResult.totalTaxCents !== p.taxCents || taxResult.shippingTaxCents < 0 || taxResult.shippingTaxCents > taxResult.totalTaxCents || taxResult.lineTaxes.length !== expected.lines.length || taxResult.lineTaxes.some((line) => !expected.lines.some((expectedLine) => expectedLine.productId === line.productId && expectedLine.variantId === line.variantId && expectedLine.stripeTaxCode === line.stripeTaxCode))) {
      throw verificationError("TAX_VERIFICATION_FAILURE", "Verified Stripe tax details do not match checkout intent.");
    }
  }
  return { taxResult, taxEnabled };
}

export function createStripeCheckoutVerificationService(config: () => StripeCheckoutVerificationConfig, database: CheckoutIntentReader, stripeFactory: (secretKey: string) => StripeCheckoutVerificationStripeClient = stripeServerClient) {
  return {
    async retrieveVerifiedCheckout(stripeCheckoutSessionId: string, context: StripeCheckoutVerificationContext = {}): Promise<VerifiedStripeCheckout> {
      if (context.expectedSessionId && context.expectedSessionId !== stripeCheckoutSessionId) throw verificationError("SESSION_INTENT_MISMATCH", "Stripe Checkout Session identity does not match ingress context.", 400);
      const stripe = stripeFactory(config().secretKey);
      let session: Stripe.Checkout.Session;
      try {
        session = await stripe.checkout.sessions.retrieve(stripeCheckoutSessionId, { expand: ["payment_intent.payment_method"] });
      } catch {
        throw verificationError("UNKNOWN_SESSION", "Stripe Checkout Session could not be retrieved.");
      }
      if (session.id !== stripeCheckoutSessionId) throw verificationError("SESSION_INTENT_MISMATCH", "Stripe Checkout Session identity does not match retrieval.", 400);
      if (session.livemode) throw new StripePaymentError("CONFIGURATION_ERROR", "Live Stripe sessions are not supported.", 503, { verificationCode: "UNKNOWN_SESSION" satisfies VerificationCode });
      if (session.mode !== "payment" || session.payment_status !== "paid") throw verificationError("NOT_PAID", "Stripe payment has not been verified as paid.");
      const metadata = parseMetadata(session);
      const intent = await database.checkoutIntent.findUnique({
        where: { id: metadata.checkoutIntentId },
        select: { id: true, status: true, snapshotVersion: true, snapshot: true, snapshotHash: true, cartId: true, cartRevision: true, customerId: true, customerEmail: true, currency: true, subtotalCents: true, discountCents: true, shippingCents: true, taxCents: true, totalCents: true, correlationId: true, stripeCheckoutSessionId: true },
      });
      if (!intent) throw verificationError("CHECKOUT_INTENT_NOT_FOUND", "Checkout intent could not be resolved.", 400);
      const snapshot = parseCheckoutIntentSnapshot(intent.snapshot);
      verifyIntentBinding(intent, session, metadata, snapshot);
      const paymentIntent = typeof session.payment_intent === "string"
        ? await stripe.paymentIntents.retrieve(session.payment_intent, { expand: ["payment_method"] })
        : session.payment_intent;
      if (!paymentIntent || typeof paymentIntent === "string") throw verificationError("STRIPE_RETRIEVAL_FAILURE", "Verified Stripe payment details are unavailable.");
      const paymentMethod = typeof paymentIntent.payment_method === "string"
        ? await stripe.paymentMethods.retrieve(paymentIntent.payment_method)
        : paymentIntent.payment_method;
      if (!paymentMethod) throw verificationError("STRIPE_RETRIEVAL_FAILURE", "Verified Stripe billing details are unavailable.");
      required(session.customer_details?.email ?? session.customer_email, "Verified Stripe customer details are unavailable.");
      const lines = (await stripe.checkout.sessions.listLineItems(session.id, { limit: 100, expand: ["data.price.product"] })).data;
      verifyStripeLines(lines, snapshot);
      const { taxResult } = verifyTotals(session, snapshot, lines);
      address(paymentIntent.shipping?.address, paymentIntent.shipping?.name ?? snapshotCustomerName(snapshot));
      address(paymentMethod.billing_details.address, paymentMethod.billing_details.name ?? snapshotCustomerName(snapshot));
      return {
        checkoutIntentId: intent.id,
        customerId: snapshotCustomerId(snapshot),
        cartId: snapshotCartId(snapshot),
        cartRevision: snapshotCartRevision(snapshot),
        snapshotVersion: snapshot.schemaVersion,
        snapshotHash: intent.snapshotHash,
        correlationId: intent.correlationId,
        ...(context.stripeEventId ? { stripeEventId: context.stripeEventId } : {}),
        stripeCheckoutSessionId: session.id,
        stripePaymentIntentId: paymentIntent.id,
        eventType: context.eventType ?? "checkout.session.completed",
        currency: "USD",
        customer: { email: snapshot.customer.email, name: snapshotCustomerName(snapshot), ...(snapshot.customer.phone ? { phone: snapshot.customer.phone } : {}) },
        shippingAddress: { ...snapshot.shippingAddress },
        billingAddress: { ...snapshot.billingAddress },
        items: snapshot.items.map(snapshotLine),
        subtotalCents: snapshot.pricing.subtotalCents,
        discountCents: snapshot.pricing.discountCents,
        shippingCents: snapshot.pricing.shippingCents,
        taxCents: snapshot.pricing.taxCents,
        totalCents: snapshot.pricing.totalCents,
        ...(taxResult ? { taxResult } : {}),
        paidAt: context.providerCreatedAt ?? new Date((paymentIntent.created ?? session.created) * 1000),
        providerCreatedAt: context.providerCreatedAt ?? new Date(session.created * 1000),
        intentMetadata: metadata,
      };
    },
  };
}
