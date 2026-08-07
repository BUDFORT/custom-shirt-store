# Stripe webhook and durable payment reconciliation

`POST /api/payments/stripe/webhook` reads a bounded raw body, verifies `stripe-signature` with `STRIPE_WEBHOOK_SECRET`, and handles only `checkout.session.completed`. Unrelated signed events return success without fulfillment work. Invalid signatures return 400. Every response uses `Cache-Control: no-store` and sanitized errors.

New Checkout Sessions are backed by a durable `CheckoutIntent` created before Stripe is contacted. Its immutable, versioned snapshot is the authoritative paid contract. Stripe metadata contains only the opaque intent ID, snapshot hash/version, and correlation ID.

After signature verification, the service retrieves the Checkout Session, Payment Intent, payment method, addresses, and line items directly from Stripe. It requires test mode, paid state, USD, zero sandbox discounts and tax, and internally consistent totals. Browser-returned session IDs and PREVIEW DTOs never determine payment state.

Webhook processing uses two transactions:

1. The receipt transaction persists or loads the `PaymentEvent` and one `PaymentRecord` per CheckoutIntent and Stripe Payment Intent. This commits the provider-verified financial fact first.
2. The fulfillment transaction conditionally decrements inventory and creates addresses, a paid Order, and immutable OrderItems from the stored intent snapshot.

Permanent snapshot, inventory, variant, design, or artwork conflicts become `REVIEW_REQUIRED` and return HTTP 200 after the payment fact is durable. Database failures before durable receipt and unexpected retryable reconciliation failures return 5xx. Duplicate deliveries resume nonterminal reconciliation; a PaymentEvent alone does not prove fulfillment completed.

Missing intent linkage creates a recovered internal trace marked `INTENT_NOT_FOUND`; it never creates an Order from Stripe metadata. Current product/variant activation, SKU, and catalog price changes do not invalidate a previously authorized snapshot. Inventory and required custom-design artwork must still be available.

The success page treats `session_id` only as an opaque lookup candidate. It distinguishes confirmed orders, payments needing review, and pending processing. The authenticated orders page exposes a minimal payment-review list.

## Retry and operational limitations

- Stripe should retry 5xx failures. Permanent reconciliation conflicts are acknowledged after becoming visible to operations.
- No scheduled reconciliation worker exists yet, so stale `SESSION_CREATED` and `RECEIVED` records require manual investigation.
- No refunds, inventory reservations, live Stripe mode, email, fulfillment integration, distributed locking, or production alerting exist yet.
- Per-process retries and PostgreSQL uniqueness/serializable transactions provide current idempotency. Production activation still requires concurrency validation, operational alerting, and refund workflows.
