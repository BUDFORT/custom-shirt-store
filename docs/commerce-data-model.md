# Commerce data model — persistence design

Status: design scaffold only. No database, checkout, payment, account, upload, or fulfillment service is connected.

## Design rules

- Persistent records use opaque durable IDs; slugs, SKUs, email addresses, and provider IDs are attributes, not primary keys.
- Money is stored in integer minor units with an explicit currency. For USD, `4800` means `$48.00`.
- Products describe shared merchandise. Variants represent the sellable color-and-size combination and own SKU, price, images, and inventory.
- Inventory tracks `onHand` and `reserved` separately. Availability is `onHand - reserved`, unless backorders are explicitly enabled.
- Orders copy product name, SKU, variant description, and unit price into immutable item snapshots so catalog edits cannot rewrite order history.
- Customers are guest-first. An order requires an email but does not require an account or durable customer record.
- Addresses are immutable snapshots on orders. No address book is assumed.
- External payment, shipment, and account identifiers are optional references and never replace internal IDs.
- Customizations are separate versioned records. A cart or order item references a locked customization instead of embedding editable design state.
- Timestamps are UTC ISO-8601 values at the application boundary.

## Relationships

```text
Product 1 ── * ProductVariant 1 ── 1 Inventory
                         │
                         ├── * PersistentCartItem * ── 1 PersistentCart
                         ├── * OrderItem * ── 1 Order
                         └── * Customization

Customer 0..1 ── * PersistentCart
Customer 0..1 ── * Order
Order 1 ── * PaymentAttempt
Order 1 ── * Shipment
Order 1 ── * Refund
```

## Required uniqueness and indexes

- `products.slug` unique.
- `product_variants.sku` unique.
- Product variant option tuple `(product_id, color, size)` unique.
- `inventory.variant_id` unique.
- `orders.order_number` unique and non-sequential externally.
- `payment_attempts.idempotency_key` unique.
- Active cart lookup indexed by anonymous token hash or customer ID and status.
- Order lookup indexed by normalized email, customer ID, status, and creation time.
- Inventory movements indexed by inventory ID and creation time.

## Lifecycle boundaries

1. Catalog publication activates a product only when at least one active, priced variant exists.
2. Cart display may use a price snapshot for continuity, but checkout must re-read authoritative variant price and availability.
3. Checkout reserves inventory in the same durable transaction that creates the pending order.
4. Payment creation uses a unique idempotency key. Provider callbacks are verified before changing payment or order status.
5. Captured payment confirms the order. Failed or expired payment releases its reservation.
6. Fulfillment decrements on-hand and reserved inventory through auditable movements.
7. Refunds are append-only records; they do not overwrite payment history.
8. Customized items must reference a locked, production-ready customization before entering an order.

## Persistence implementation decision still required

The records are provider-neutral. The next persistence implementation must choose a relational store and add:

- database schema and migrations;
- foreign keys, check constraints, uniqueness, and indexes;
- transactional inventory reservation;
- repository functions using prepared/parameterized queries;
- authorization boundaries for administrative writes;
- backup, retention, privacy deletion, and audit policies.

The current device-local cart remains temporary UI state and is not an authoritative commerce record.
