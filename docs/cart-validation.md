# Authoritative cart validation

`CART_SERVER_VALIDATION="enabled"` validates additions, quantity increases, and cart snapshots directly against PostgreSQL. Validation queries are uncached and fail closed. `disabled` is maintenance mode: snapshots remain visible, removal and quantity decreases remain available, and additions or increases are disabled.

The browser-provided current quantity is sufficient only for this non-checkout cart. It is not trusted for order creation. A future checkout must revalidate the complete cart and inventory transactionally; add-to-cart validation does not reserve stock.

Version 2 localStorage uses database variant IDs for identity. Identical IDs merge and different IDs remain separate. Stored product, SKU, price, and visual values are display snapshots and remain untrusted until revalidation. Version 1 entries are resolved using slug, color, and size and are not overwritten during a validation outage.

Validation endpoints cap batches at 50 entries and request bodies at 32 KiB. Development has a conservative in-memory request guard. Production should apply IP/user-aware limits at the reverse proxy or deployment platform; an in-memory map is not a distributed production limiter.

Integration tests never fall back to `DATABASE_URL`. Set a distinct `TEST_DATABASE_URL` whose database name ends in `_test`, apply committed migrations to it with `prisma migrate deploy`, then set `RUN_DATABASE_TESTS=1`. Fixtures use unique IDs and cleanup only their own rows. Tests never reset, truncate, drop, or recreate a database.
