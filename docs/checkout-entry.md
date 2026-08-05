# Cart checkout entry

The cart page links to `/checkout` only after the existing `CartProvider` state confirms that the cart is hydrated, nonempty, idle, authoritatively verified, outside maintenance, free of warnings, and free of blocking corrections.

`MIGRATED` is informational. `PRICE_CHANGED`, `INSUFFICIENT_INVENTORY`, and `UNAVAILABLE` remain blocking until resolved or acknowledged through the existing cart controls. A valid low-stock item does not block checkout.

When ready, the control is a Next.js `Link`. Otherwise it is a native disabled button associated with a concise status explanation through `aria-describedby`. The cart page does not call `/api/checkout/prepare`; preparation remains the responsibility of the checkout form. Following the link does not mutate cart contents.

This integration changes no provider state, storage, cart identity, validation behavior, checkout contract, pricing, inventory, database, order, or payment behavior.
