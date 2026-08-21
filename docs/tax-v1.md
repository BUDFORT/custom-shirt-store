# Tax V1

Tax V1 is a retail-only, US-only Stripe Tax design. It does not support resale or wholesale exemptions, customer tax-exempt status, certificates, tax-ID collection, or exemption workflows. Customization does not alter classification.

The catalog is explicit and fail-closed:

- `APPAREL` → `txcd_30011000`
- `PRINTED_STICKER`, `PRINTED_PACKAGING`, `DTF_TRANSFER` → `txcd_20090028`
- `UNSUPPORTED` → no Stripe code; payment-capable checkout is rejected.

CheckoutIntent V3 records the immutable merchandise, discount, shipping, destination, and line tax-code inputs with `PENDING_STRIPE_CALCULATION`. After a signed paid webhook, the order stores Stripe’s verified total tax, verified shipping tax, per-line result, and Stripe Checkout Session as the provider-result identity. Browser totals are never accepted.

`TAX_V1` defaults to `disabled`. Even when enabled, payment-capable Tax V1 requires production checkout mode plus `TAX_V1_PROVIDER=stripe-tax`, `TAX_V1_STRIPE_REGISTRATIONS=verified`, and `TAX_V1_STRIPE_ORIGIN=verified`. The current sandbox gateway keeps automatic tax disabled; no development or sandbox setting can silently activate Tax V1.

Tax V1 does not reserve inventory, create tax-exemption records, or make Stripe the source of merchandise pricing or order identity. A future production payment gateway must use the server-only Tax V1 projection, then webhook reconciliation must remain the only source of a durable paid tax result.
