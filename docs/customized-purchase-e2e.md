# Customized purchase Playwright E2E

The browser suite is deliberately opt-in because it creates synthetic designs, uploads synthetic artwork to the configured private test storage, creates a Stripe **test-mode** Checkout Session, and writes to an isolated test database.

Install the browser runtime once:

```powershell
pnpm exec playwright install chromium
```

Run only against a migrated and seeded database whose name clearly identifies it as an E2E/test database:

```powershell
$env:RUN_CUSTOMIZED_PURCHASE_E2E = "1"
$env:E2E_DATABASE_URL = "postgresql://.../customshirtstore_e2e"
pnpm test:e2e:customized
```

The server is started by Playwright at `http://127.0.0.1:3100`; its `DATABASE_URL` is overridden only for that process. `SITE_URL` is similarly set to that isolated local origin. The test fails closed when `E2E_DATABASE_URL` is absent or does not look like an E2E/test database.

The suite uses a deterministic one-pixel synthetic PNG and real browser DOM interactions. It verifies local-draft isolation, front/back persistence, customized design save, cart-to-checkout, and the Stripe sandbox session redirect.

Set `E2E_STRIPE_HOSTED_UI=1` only when the sandbox account permits local automated test-card checkout. The optional second half fills Stripe's hosted test form with Stripe's standard test card, generates a signed **test fixture** webhook for the resulting real paid session, and verifies the durable PaymentRecord, Order, inventory change, order-owned SOURCE_COPY, success page, authenticated admin artifact download, and checksum. The application webhook still retrieves the Checkout Session directly from Stripe; no browser input supplies payment truth. This is not a replacement for an externally delivered Stripe webhook in deployment.

Never run this suite with a production database, live Stripe key, or production object-storage prefix.
