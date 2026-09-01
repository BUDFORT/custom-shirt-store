# Stripe sandbox payment foundation

`POST /api/payments/stripe/session` is retained for compatibility. Embedded Checkout accepts cart lines only; Stripe Checkout collects the shipping address and presents the server-supplied shipping options. Neither flow accepts browser-authoritative merchandise prices, shipping amounts, totals, inventory, redirect URLs, draft/session IDs, or idempotency keys.

Enable with `STRIPE_PAYMENTS=enabled`, `STRIPE_PAYMENT_MODE=sandbox`, an `sk_test_` `STRIPE_SECRET_KEY`, configured `STRIPE_SHIPPING_RATE_IDS`, and a validated `SITE_URL`. The shipping-rate value is a comma-separated list of pre-created Stripe Shipping Rate IDs; Stripe Checkout owns the selected rate and amount. Live mode and live keys fail closed. `STRIPE_WEBHOOK_SECRET` is a future placeholder and is not consumed. Development preview pricing and sandbox payment pricing are separate implementations.

Shipping Rate IDs are ordered deterministically in the comma-separated environment value. They are reusable Stripe test-mode objects, and can be offered to every supported product family and mixed cart. The application does not calculate shipping or submit fixed shipping amounts. Stripe receives server-authoritative merchandise line items, configured Shipping Rate IDs, disabled automatic tax and promotion codes, and server-generated return URLs. After payment, the server retrieves the Checkout Session and records the verified selected rate, shipping amount, address, and total.

## Future live-mode cutover

Do not reuse sandbox Shipping Rate IDs in production. Before live payments are enabled:

1. Recreate the approved Shipping Rates in Stripe live mode.
2. Obtain the resulting live-mode `shr_...` IDs in the intended display order.
3. Configure production `STRIPE_SHIPPING_RATE_IDS` alongside live Stripe credentials in production-only secret storage.
4. Verify the live/test key and Shipping Rate IDs are from the same Stripe mode; a rate configured for the wrong account or mode will fail when Checkout Session creation calls Stripe.
5. Perform a production checkout smoke test and confirm the retrieved Session’s shipping amount, selected rate, and Order snapshot.

The current application configuration accepts `STRIPE_PAYMENT_MODE=sandbox` and `sk_test_` keys only. Live mode remains fail-closed until separately approved and implemented.

The client keeps no Stripe state in browser storage and disables duplicate clicks while pending. The server hashes normalized request data and a five-minute time bucket for Stripe idempotency, plus a 30-second per-process pending-request map. This is not durable, is not shared across instances, and is cleared by restarts. It cannot replace a persisted payment-attempt record.

No application order, payment, customer, address, inventory reservation, inventory decrement, or checkout attempt is persisted. Stripe test Checkout itself creates external test objects. A return URL or query-string session ID is not payment proof. Future signed webhooks, durable orders, transactional inventory handling, fulfillment, refunds, and reconciliation remain required.
