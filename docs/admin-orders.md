# Admin Orders Foundation

This internal dashboard exposes verified orders only after server-side ADMIN authorization. It is not protected by route obscurity or client-side redirects.

## Configuration

Set `ADMIN_AUTH=enabled`, a normalized `ADMIN_BOOTSTRAP_EMAIL`, an offline-generated scrypt password hash, and an independent random `ADMIN_SESSION_SECRET` of at least 32 characters. The accepted runtime hash format is `scrypt$16384$8$1$<hex salt>$<hex derived key>`. In a Next.js `.env` file, escape each separator as `\$` because environment expansion otherwise consumes it. Do not commit real values.

Login creates an eight-hour opaque session. Only its SHA-256 digest is stored in PostgreSQL; the raw token exists only in an HttpOnly, SameSite=Strict cookie that is Secure in production. Logout revokes the database row. Expired session cleanup is not automated yet.

## Authorization and privacy

Every page authorizes before making an order query. Every write additionally validates Origin, a session-bound CSRF token, an allowlisted request, the database status, and `Order.version`. Pages are dynamic, noindex/nofollow/noarchive, and private/no-store. List projections exclude addresses, phones, item rows, and payment-event details.

## Fulfillment

The only transitions are `UNFULFILLED -> IN_PRODUCTION -> READY_TO_SHIP -> SHIPPED -> COMPLETED`. `CANCELLED` is terminal but cannot be selected. A transition atomically increments `Order.version` and appends `OrderFulfillmentEvent`. It never changes payment state or inventory.

## Integration tests

Admin integration tests run only when `RUN_ADMIN_DATABASE_TESTS=1`. `TEST_DATABASE_URL` is mandatory, must differ from `DATABASE_URL`, and its database name must end in `_test`. Fixtures must use a unique prefix and cleanup must be limited to those fixtures.

## Operational limitations

This version has one bootstrap administrator, no MFA, no employee lifecycle, and only per-process development rate limiting. Production requires distributed rate limiting and should adopt an identity provider with MFA. There are no refunds, cancellation writes, carrier integrations, tracking, notifications, internal notes, read-access audit, or automated expired-session cleanup.
