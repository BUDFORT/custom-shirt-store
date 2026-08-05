# Stripe webhook and order foundation

`POST /api/payments/stripe/webhook` reads the raw request body, verifies `stripe-signature` with `STRIPE_WEBHOOK_SECRET`, and handles only `checkout.session.completed`. Unrelated signed events return success without database work. Invalid signatures return 400. The endpoint always uses `Cache-Control: no-store` and returns sanitized errors.

After signature verification, the service retrieves the Checkout Session directly from Stripe with expanded merchandise products and payment details. It requires test mode, `mode=payment`, `payment_status=paid`, USD, zero discounts, zero sandbox tax, internally consistent totals, Stripe-collected billing details, server-supplied shipping details, and authoritative product/variant/SKU metadata. Browser-returned session IDs and PREVIEW DTOs never determine payment state.

The order transaction checks event/session duplicates, reloads current active variants, compares SKU and unit price, confirms inventory, decrements inventory conditionally, creates shipping and billing snapshots, creates a PAID order and items, and records the PaymentEvent. All writes occur in one Prisma transaction. Unique Stripe event, Checkout Session, and Payment Intent constraints provide concurrent-delivery idempotency. A failed transaction rolls back inventory and every order record; Stripe receives a non-2xx response so it can retry.

The success page treats `session_id` only as an opaque lookup candidate. It displays an order number only when a PAID order and verified PaymentEvent exist. Otherwise it displays pending verification.

Current limitations include test mode only, no refunds, no fulfillment, no email receipts, no reservation before payment, no handling for asynchronous payment events, and no recovery workflow when inventory becomes unavailable after payment. Operational alerting and reconciliation are still required.
