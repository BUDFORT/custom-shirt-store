# Stripe sandbox payment foundation

`POST /api/payments/stripe/session` accepts normalized customer/address data plus variant IDs, quantities, an optional sandbox shipping service, and discount codes. It never accepts a PREVIEW session, prices, totals, inventory, redirect URLs, draft/session IDs, or idempotency keys. Every non-deduplicated request performs the existing direct uncached Prisma `findMany` validation and reconstructs pricing and a fresh immutable Order Draft in memory.

Enable with `STRIPE_PAYMENTS=enabled`, `STRIPE_PAYMENT_MODE=sandbox`, an `sk_test_` `STRIPE_SECRET_KEY`, and a validated `SITE_URL`. Live mode and live keys fail closed. `STRIPE_WEBHOOK_SECRET` is a future placeholder and is not consumed. Development preview pricing and sandbox payment pricing are separate implementations.

Sandbox pricing is USD and US-only, rejects discounts, charges $8 standard shipping below $100 and $0 at or above $100, and uses zero test tax. This is not a tax determination. Stripe receives authoritative merchandise line items, a fixed shipping option, disabled automatic tax and promotion codes, and server-generated return URLs. Success returns only `{ checkoutUrl }` with `Cache-Control: no-store`.

The client keeps no Stripe state in browser storage and disables duplicate clicks while pending. The server hashes normalized request data and a five-minute time bucket for Stripe idempotency, plus a 30-second per-process pending-request map. This is not durable, is not shared across instances, and is cleared by restarts. It cannot replace a persisted payment-attempt record.

No application order, payment, customer, address, inventory reservation, inventory decrement, or checkout attempt is persisted. Stripe test Checkout itself creates external test objects. A return URL or query-string session ID is not payment proof. Future signed webhooks, durable orders, transactional inventory handling, fulfillment, refunds, and reconciliation remain required.
