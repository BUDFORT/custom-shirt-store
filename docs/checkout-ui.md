# Checkout UI

The `/checkout` route is a customer-facing interface over the existing `POST /api/checkout/prepare` foundation. It reads the current in-memory cart context, collects customer and address information, and sends only variant IDs and quantities for cart lines. Product snapshots, SKUs, prices, totals, inventory, visuals, timestamps, draft IDs, and session IDs are never sent.

Prepared checkout sessions live only in React component state. They are cleared when customer, shipping, billing, or cart input changes and are never written to localStorage, sessionStorage, cookies, URLs, or a database. Refreshing the page discards the preview.

The interface displays development sessions as `PREVIEW CHECKOUT` and explicitly states that they are not payment-ready. It contains no payment or order-submission controls. Corrections are displayed without modifying cart quantities, prices, or items; customers are directed back to the cart.

The existing cart checkout control intentionally remains unchanged and is not linked to `/checkout` in this branch. Connecting that control is deferred to the next small follow-up branch.

The route is responsive and keyboard-accessible. Native labels, fieldsets, legends, error associations, alert/status regions, focus movement, pending state, and visible global focus styling are preserved. No Checkout Foundation, cart persistence, Prisma, migration, order, payment, or inventory-reservation behavior is changed.
