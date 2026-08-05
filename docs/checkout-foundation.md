# Checkout foundation

Checkout preparation is server-only, nonpersistent, and read-only. `POST /api/checkout/prepare` accepts normalized customer and address data plus variant IDs, quantities, optional previous prices, discount codes, and a requested shipping service. PostgreSQL supplies product, variant, SKU, inventory, and authoritative price data through one uncached Prisma batch query. The endpoint never reads or writes the Prisma Order, OrderItem, Customer, or Address models.

## Modes

`CHECKOUT_FOUNDATION="disabled"` returns a sanitized maintenance response without affecting browsing or the Stage 5 cart. `enabled` permits preparation.

`CHECKOUT_PRICING_MODE="development"` is accepted only outside `NODE_ENV="production"`. It uses no discounts, US-only Development Standard shipping ($8 below a $100 post-discount merchandise subtotal and free at or above $100), and tax status `NOT_REQUIRED` with $0 tax. These are test values, not launch pricing or a tax determination. Sessions are always `PREVIEW`, have `paymentReady: false`, and state that they are not payment-ready.

`CHECKOUT_PRICING_MODE="production"` requires explicit real discount, shipping, and tax providers. This branch configures none, so production mode fails closed. There is no fallback to development adapters, and the development adapter instances are rejected from a production registry.

## Trust and concurrency

Every total is recalculated from database prices using checked integer USD cents. Browser totals, names, SKUs, inventory, timestamps, IDs, and returned session data are untrusted. A returned session must never be accepted as payment proof; future payment initiation must reconstruct and revalidate the checkout server-side.

Sessions expire after 15 minutes only to limit staleness. Preparation does not reserve or hold inventory. Inventory may change immediately after validation. Future durable checkout must add a server-owned record and transactionally validate and reserve or decrement inventory before order creation or payment confirmation. Stripe may later receive only a newly validated server projection and must not become the catalog, price, inventory, or order source of truth.

The endpoint caps JSON bodies at 32 KiB and carts at 50 lines. Development has a conservative in-memory limiter. Production requires distributed rate limiting at the deployment edge or reverse proxy.

## Isolated integration tests

Integration tests use only `TEST_DATABASE_URL`, require a database name ending in `_test` or `-test`, and require `RUN_DATABASE_TESTS=1`. The checkout integration test performs reads only and expects the isolated database to have committed migrations and seed data. It never falls back to `DATABASE_URL`.
