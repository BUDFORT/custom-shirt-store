# Durable Payment Reconciliation Design

Status: Phase 1 and the core of Phase 2 implemented in `feature/payment-reconciliation`.

## Implementation notes (2026-08-07)

- `CheckoutIntentSnapshotV1` is persisted and SHA-256 hashed before Stripe Session creation. It contains the server-authorized customer/address, catalog lines, totals, and complete immutable design/artwork checksum snapshots.
- Stripe metadata is limited to checkout-intent ID, snapshot hash/version, and correlation ID. The Stripe idempotency key is derived from the persisted intent identity and is never accepted from the browser.
- Webhook processing commits `CheckoutIntent`, `PaymentRecord`, and `PaymentEvent` before the separate inventory/order transaction. Permanent snapshot, inventory, variant, design, or artwork conflicts return HTTP 200 after becoming visible as `REVIEW_REQUIRED`.
- Missing intent linkage creates a `RECOVERED_STRIPE` intent and a durable `INTENT_NOT_FOUND` review record. Recovered Stripe metadata is never used to auto-fulfill an order.
- The customer success page distinguishes confirmed, review-required, and pending states. The authenticated orders page includes a minimal payment-review table.
- Existing paid sandbox orders are not destructively backfilled; the success page retains a read-only legacy `Order` + verified `PaymentEvent` lookup for their Session IDs. All newly created Sessions use CheckoutIntent/PaymentRecord.
- Automatic review retries, refunds, scheduled reconciliation, monitoring, and live Stripe remain deferred. `PaymentEvent.orderId` stays one-to-one temporarily for compatibility; Checkout Session IDs are no longer unique on events.

## Objective

Every Stripe-confirmed successful payment must leave a durable, searchable internal financial record even when order creation or fulfillment cannot proceed automatically. Payment receipt and fulfillment acceptance are separate facts. A fulfillment failure must never roll back or erase the payment fact.

The design remains inside the existing Next.js modular monolith and PostgreSQL/Prisma boundary.

## Current flow and failure point

The current flow is:

1. The browser sends primitive customer, address, variant, design, and quantity inputs to `POST /api/payments/stripe/session`.
2. `createStripePaymentService()` performs a fresh Prisma catalog/design validation, calculates sandbox pricing, creates an in-memory `OrderDraftDto`, and projects authoritative Stripe line items.
3. `createStripeGateway()` creates a hosted Checkout Session. Product, variant, SKU, and optional design IDs are copied into Stripe Product metadata. No internal checkout or payment record is persisted.
4. Stripe sends `checkout.session.completed` to `POST /api/payments/stripe/webhook`.
5. The webhook verifies the signature, retrieves the Checkout Session, Payment Intent, payment method, addresses, and line items directly from Stripe, and verifies paid status and totals.
6. `createOrderService().createPaidOrder()` opens one Prisma transaction. It rejects duplicate event/session IDs, reloads the live product variants, rechecks active states, SKU, price, designs, artwork, and inventory, decrements inventory, creates addresses, order, items, and `PaymentEvent`, and locks designs.
7. Any catalog, inventory, design, or write failure rolls back the whole transaction. The route returns HTTP 500 so Stripe retries.

The dangerous boundary is step 6: a successful Stripe payment and the durable record of that payment are committed in the same transaction as fulfillment acceptance. A permanent fulfillment conflict therefore prevents the payment record from ever existing.

Current evidence:

- `lib/payments/stripe/service.ts`: checkout reconstruction and session creation.
- `lib/payments/stripe/gateway.ts`: Stripe Session metadata and redirect URLs.
- `lib/payments/stripe/webhook.ts`: signature verification and Stripe retrieval.
- `lib/payments/stripe/order-service.ts`: live catalog checks, inventory decrement, order, and `PaymentEvent` transaction.
- `app/api/payments/stripe/webhook/route.ts`: retryable HTTP 500 mapping.
- `prisma/schema.prisma`: `PaymentEvent` is currently inseparable from an `Order`.

## Core architectural rule

Split the lifecycle into three durable facts:

1. **Checkout intent:** what the server authorized the customer to pay for before redirecting to Stripe.
2. **Payment record:** what Stripe cryptographically verified as paid.
3. **Order:** what the store accepted for fulfillment and inventory consumption.

The checkout intent is persisted before Stripe Session creation. The verified payment record is committed before fulfillment validation. Order creation remains transactional with inventory decrement, but failure creates or retains `REVIEW_REQUIRED` rather than erasing the payment.

```text
Authoritative checkout validation
  -> durable CheckoutIntent
  -> Stripe Checkout Session
  -> signed webhook + direct Stripe retrieval
  -> durable PaymentRecord and PaymentEvent
  -> fulfillment reconciliation
       -> Order + inventory decrement
       OR
       -> REVIEW_REQUIRED / REFUND_REQUIRED
```

## Recommended state model

### CheckoutIntentStatus

- `CREATED`: immutable checkout snapshot committed; no Stripe Session is linked yet.
- `SESSION_CREATED`: Stripe Session ID was linked successfully.
- `PAYMENT_RECEIVED`: a verified `PaymentRecord` exists.
- `EXPIRED`: unpaid Stripe Session expired.
- `CANCELLED`: payment flow was cancelled before payment.
- `SESSION_CREATION_FAILED`: Stripe Session creation failed after the intent was persisted; safe to retry idempotently.

`CheckoutIntent` describes preparation, not payment truth.

### PaymentRecordStatus

- `RECEIVED`: Stripe payment is verified and durable; reconciliation has not completed.
- `ORDER_CREATED`: order and inventory transaction committed successfully.
- `REVIEW_REQUIRED`: payment is valid but automatic fulfillment cannot proceed or the intent cannot be matched safely.
- `REFUND_REQUIRED`: an authorized operator determined that the paid item cannot be fulfilled.
- `REFUNDED`: a future verified Stripe refund event confirms the refund. This state must not be set merely because an admin clicked a button.

Do not use `FAILED` for a successfully paid record. Session-creation failures belong to `CheckoutIntent`; reconciliation failures belong to `REVIEW_REQUIRED`.

### OrderStatus

Payment status should eventually be removed from `OrderStatus`. Recommended order states are:

- `OPEN`
- `CANCELLED`
- `COMPLETED`

For a minimum-risk first migration, existing orders may remain `PAID` while `PaymentRecord.status` becomes authoritative for payment. Renaming existing order states can be deferred to a later migration.

### FulfillmentStatus

Recommended states:

- `UNFULFILLED`
- `ON_HOLD`
- `IN_PRODUCTION`
- `READY_TO_SHIP`
- `SHIPPED`
- `COMPLETED`
- `CANCELLED`

`ON_HOLD` is useful only if a review case is represented by an actual order. The minimum design does not require creating an order for an unfulfillable payment; the `PaymentRecord` review queue is sufficient.

## Minimum additive data model

The recommended minimum is `CheckoutIntent`, `PaymentRecord`, and an expanded append-only `PaymentEvent`. A versioned JSON snapshot keeps the migration small while preserving exact server-authorized input. Normalized item tables can be introduced later if reporting requirements justify them.

### CheckoutIntent

Purpose: durable pre-Stripe statement of the exact server-authorized checkout.

Suggested fields:

```prisma
model CheckoutIntent {
  id                      String               @id @default(cuid())
  status                  CheckoutIntentStatus @default(CREATED)
  source                  CheckoutIntentSource @default(STOREFRONT)
  snapshotVersion         Int
  snapshot                Json
  snapshotHash            String
  customerEmail           String
  currency                String
  subtotalCents           Int
  discountCents           Int
  shippingCents           Int
  taxCents                Int
  totalCents              Int
  correlationId           String               @unique
  idempotencyKeyHash      String               @unique
  stripeCheckoutSessionId String?              @unique
  expiresAt               DateTime
  paymentRecord           PaymentRecord?
  events                  PaymentEvent[]
  createdAt               DateTime             @default(now())
  updatedAt               DateTime             @updatedAt

  @@index([status, expiresAt])
  @@index([customerEmail, createdAt])
  @@index([createdAt])
}
```

`CheckoutIntentSource` should distinguish `STOREFRONT` from `RECOVERED_STRIPE`. `RECOVERED_STRIPE` is used only when a valid paid Stripe Session cannot be matched to a normal intent; it creates a traceable review case rather than an order.

Immutable after creation:

- `snapshotVersion`
- `snapshot`
- `snapshotHash`
- customer email
- currency and totals
- correlation ID
- idempotency hash

Mutable lifecycle fields:

- status
- Stripe Checkout Session ID, set once
- timestamps

The Stripe idempotency key should be deterministically regenerated from the intent ID and snapshot hash. Store only its hash if operational lookup is needed.

### Checkout intent snapshot

The snapshot is generated only after fresh, uncached server validation and pricing. It must never contain browser-provided prices or totals.

Minimum versioned structure:

```ts
type CheckoutIntentSnapshotV1 = Readonly<{
  schemaVersion: 1;
  customer: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
  };
  shippingAddress: CheckoutAddressDto;
  billingAddress: CheckoutAddressDto;
  items: ReadonlyArray<{
    lineKey: string;
    productId: string;
    variantId: string;
    designId?: string;
    sku: string;
    productName: string;
    variantDescription: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
    designSnapshot?: {
      designId: string;
      version: number;
      designHash: string;
      printSchemaVersion: number;
      configuration: unknown;
      assets: ReadonlyArray<{
        id: string;
        fileName: string;
        contentType: string;
        sha256: string;
      }>;
    };
  }>;
  pricing: {
    currency: "USD";
    subtotalCents: number;
    discountCents: number;
    shippingCents: number;
    taxCents: number;
    totalCents: number;
    shippingServiceId: string;
  };
  validatedAt: string;
}>;
```

The full design snapshot must be captured before redirect, not reconstructed from a potentially changed design after payment. Artwork bytes and private storage keys must not enter the snapshot or Stripe metadata.

### PaymentRecord

Purpose: durable financial truth established only from a verified Stripe payment.

Suggested fields:

```prisma
model PaymentRecord {
  id                    String              @id @default(cuid())
  checkoutIntentId      String              @unique
  checkoutIntent        CheckoutIntent      @relation(fields: [checkoutIntentId], references: [id], onDelete: Restrict)
  status                PaymentRecordStatus @default(RECEIVED)
  stripePaymentIntentId String              @unique
  currency              String
  amountPaidCents       Int
  paidAt                DateTime
  verifiedAt            DateTime
  orderId               String?             @unique
  order                 Order?              @relation(fields: [orderId], references: [id], onDelete: Restrict)
  reviewReason          PaymentReviewReason?
  reviewDetails         Json?
  resolutionNote        String?
  resolvedBy            String?
  resolvedAt            DateTime?
  version               Int                 @default(1)
  events                PaymentEvent[]
  createdAt             DateTime            @default(now())
  updatedAt             DateTime            @updatedAt

  @@index([status, createdAt])
  @@index([reviewReason, createdAt])
  @@index([paidAt])
}
```

Useful review reasons:

- `INTENT_NOT_FOUND`
- `SNAPSHOT_MISMATCH`
- `AMOUNT_MISMATCH`
- `INVENTORY_INSUFFICIENT`
- `VARIANT_MISSING`
- `DESIGN_UNAVAILABLE`
- `ARTWORK_UNAVAILABLE`
- `ORDER_WRITE_FAILED`
- `MANUAL_REVIEW`

`reviewDetails` must be sanitized structured data, such as affected variant IDs and requested/available quantities. It must not contain stack traces, secrets, connection strings, raw Stripe objects, or private artwork keys.

The Stripe Checkout Session ID belongs to `CheckoutIntent`. The Stripe Payment Intent ID belongs to `PaymentRecord`. This avoids duplicating normal identifiers. A recovered intent receives the verified Session ID before its payment record is created.

### PaymentEvent

`PaymentEvent` should become an append-only receipt rather than a one-to-one order proof.

Recommended changes:

- Keep `stripeEventId @unique`.
- Add nullable `checkoutIntentId` and `paymentRecordId` relations.
- Make `orderId` nullable and non-unique for migration compatibility.
- Remove uniqueness from `stripeCheckoutSessionId`; a session can have multiple event types over time.
- Add `providerCreatedAt`, `receivedAt`, `processedAt`, and an outcome such as `RECEIVED`, `PROCESSED`, `IGNORED`, or `FAILED`.
- Keep event payload out of the database unless a redacted/minimized audit payload is explicitly required.

Existing rows can be backfilled through their order's Stripe Session and Payment Intent IDs. Existing unique event and session protections remain in force during transition.

### Existing Order fields

During migration, keep `Order.stripeCheckoutSessionId` and `Order.stripePaymentIntentId` for compatibility, but treat them as denormalized legacy references. New code should resolve payment identity through `PaymentRecord`. Remove or relax the duplicate fields only in a later migration after all readers move.

## Inventory policy

### Option A: reserve before Stripe

Advantages:

- Lowest oversell probability.
- Payment usually maps directly to a fulfillable order.

Costs:

- Requires reservation rows, expiration, release jobs, abandoned-session handling, and concurrency rules.
- Checkout Sessions can remain open long enough to reduce sellable inventory unnecessarily.

### Option B: revalidate after payment and review conflicts

Advantages:

- Smallest change to the current system.
- No reservation expiry infrastructure.
- Every payment remains recoverable when paired with `CheckoutIntent` and `PaymentRecord`.

Costs:

- A customer can pay for inventory that sold moments earlier.
- Operations must fulfill later or refund promptly.

### Option C: controlled oversell

This is not recommended. It hides the conflict and can produce fulfillment promises the store cannot meet.

### Option D: hybrid

Persist the intent and use post-payment review now; add reservations only for scarce variants later. This avoids premature complexity while leaving a clean upgrade path.

### Recommendation

Use **Option B as the initial production-safe policy**, architected as the first step of Option D. This storefront's expected early volume and made-to-order nature do not justify reservation infrastructure yet. Inventory conflicts must produce `REVIEW_REQUIRED`, never a missing payment and never an automatic oversell.

Current product publication, variant status, SKU, and price changes after Session creation should not independently block order creation. The immutable checkout intent records what the server validly offered and what Stripe charged. Reconciliation should compare Stripe to that snapshot, not to the current price or SKU. Live catalog state remains useful for fulfillment diagnostics, but it must not rewrite the paid contract.

Inventory must still be decremented conditionally and atomically when the order is accepted. Missing inventory or insufficient quantity produces review without decrement.

## Session creation algorithm

```text
parse browser primitives
fresh uncached catalog/design validation
authoritative pricing
build immutable CheckoutIntentSnapshotV1
compute snapshotHash

DB transaction A:
  create CheckoutIntent(CREATED, snapshot, totals, correlationId, expiresAt)
commit

derive deterministic Stripe idempotency key from intentId + snapshotHash
create Stripe Checkout Session using only intent snapshot values
metadata:
  checkoutIntentId
  snapshotVersion
  snapshotHash
  correlationId

DB transaction B:
  set stripeCheckoutSessionId once
  CREATED/SESSION_CREATION_FAILED -> SESSION_CREATED
commit

return Stripe URL only
```

If Stripe creation fails, mark `SESSION_CREATION_FAILED`; retry with the same deterministic Stripe idempotency key. If Stripe succeeds but transaction B fails, the Session metadata still carries `checkoutIntentId`, allowing the webhook to repair the link.

## Webhook algorithm

Stripe retrieval and signature verification remain outside the database transaction. No browser-returned session ID is trusted.

```text
POST /api/payments/stripe/webhook
  read bounded raw body
  verify Stripe signature
  if event is unrelated:
    optionally persist ignored event
    return 200

  retrieve Checkout Session directly from Stripe
  retrieve Payment Intent, customer/address, and line items
  require test/live mode expected by deployment
  require mode=payment and payment_status=paid

  resolve CheckoutIntent:
    1. metadata.checkoutIntentId with strict ID validation
    2. stripeCheckoutSessionId
    3. otherwise prepare a RECOVERED_STRIPE intent from verified Stripe facts

  compare verified Stripe identity, currency, quantities, line amounts,
  totals, and snapshotHash with the persisted intent snapshot

  DB transaction 1: durable payment receipt
    upsert/fetch CheckoutIntent by unique session/intent identity
    insert PaymentEvent by unique stripeEventId, or load existing event
    upsert/fetch PaymentRecord by unique checkoutIntentId/paymentIntentId
    set financial facts from verified Stripe values only
    set PaymentRecord:
      RECEIVED when intent comparison succeeds
      REVIEW_REQUIRED when intent is missing or comparison fails
    set CheckoutIntent PAYMENT_RECEIVED
  commit

  if PaymentRecord is REVIEW_REQUIRED:
    return 200; alert operations

  DB transaction 2: fulfillment reconciliation
    lock PaymentRecord row, or use a serializable transaction
    if status is ORDER_CREATED:
      return existing order (idempotent)
    load immutable CheckoutIntent snapshot
    validate snapshot schema/hash
    group quantities by variantId
    load current inventory and required design/artwork availability

    do not reject only because current product/variant is inactive
    do not reject only because current SKU or catalog price changed

    if fulfillment validation fails:
      update PaymentRecord -> REVIEW_REQUIRED with sanitized reason/details
      commit
      return 200

    conditionally decrement each Inventory row where quantity >= demand
    if any decrement fails:
      roll back transaction 2
      in a short follow-up transaction set REVIEW_REQUIRED / INVENTORY_INSUFFICIENT
      return 200

    create immutable addresses, Order, and OrderItems from CheckoutIntent snapshot
    lock referenced designs
    link PaymentRecord.orderId
    update PaymentRecord -> ORDER_CREATED
  commit

  mark PaymentEvent PROCESSED if not already terminal
  return 200
```

An alternative is to include the review-state update in the same transaction after locking and validation, before any inventory writes. The key invariant is that transaction 1 has already committed the payment fact.

### Idempotency and concurrency

- `stripeEventId` remains unique.
- `CheckoutIntent.stripeCheckoutSessionId` remains unique.
- `PaymentRecord.checkoutIntentId`, `PaymentRecord.stripePaymentIntentId`, and `PaymentRecord.orderId` are unique.
- Duplicate events must resume reconciliation when the payment is nonterminal; they must not return early merely because `PaymentEvent` exists.
- Concurrent deliveries serialize on the payment record or use a serializable transaction. After the first commits `ORDER_CREATED`, the second returns the existing order.
- Conditional inventory decrement remains the final concurrency guard.
- Any transaction 2 failure rolls back order and inventory while leaving transaction 1's payment record intact.

## Scenario behavior

1. **Normal payment:** receipt commits, inventory decrements, order is created, payment becomes `ORDER_CREATED`.
2. **Insufficient inventory:** receipt commits, no inventory decrement, payment becomes `REVIEW_REQUIRED`.
3. **Product becomes inactive:** use the valid intent snapshot. Create the order if inventory and production inputs remain available; record a diagnostic notice if desired.
4. **Variant becomes inactive:** same policy as product inactivity. Inactivity after sale does not invalidate the paid contract.
5. **Catalog price changes:** Stripe is compared to the intent price. Current price is irrelevant to this paid sale.
6. **SKU changes:** use the intent's SKU snapshot. Current SKU may be displayed as diagnostic information only.
7. **Database unavailable:** return 500. Stripe retries. The preexisting intent remains a trace. A reconciliation poller also checks stale `SESSION_CREATED` intents against Stripe.
8. **Webhook retry:** upsert/unique constraints load the same payment and resume nonterminal reconciliation safely.
9. **Concurrent webhook:** row serialization plus unique constraints creates at most one order and one inventory decrement.
10. **Partial order transaction failure:** transaction 2 rolls back, payment remains `RECEIVED`; retry resumes.
11. **Delayed webhook:** intent remains `SESSION_CREATED`; monitoring flags it after a threshold. Stripe retry or reconciliation polling processes it later.
12. **Design validation fails:** intent's immutable design snapshot remains the contract. Missing/mismatched snapshot or unavailable artwork produces `REVIEW_REQUIRED`, not a blank item and not a missing payment.
13. **Manual resolution:** admin replenishes inventory or repairs artwork, then safely retries reconciliation; otherwise marks `REFUND_REQUIRED`.
14. **Malformed/missing metadata:** create or update a `RECOVERED_STRIPE` intent and `REVIEW_REQUIRED` payment from verified Stripe data. Never auto-create an order.

## Failure and recovery matrix

| Failure | Current behavior | Desired behavior | Recovery |
|---|---|---|---|
| Database outage before Session creation | No payment possible | Intent creation fails closed | Customer retries |
| Stripe Session succeeds, DB link update fails | No durable session link | Metadata identifies durable intent | Webhook repairs link |
| Database outage during webhook | No record yet; HTTP 500 | Existing intent remains; HTTP 500 | Stripe retry and reconciliation poller |
| Inventory conflict | Entire order/payment transaction rolls back | Durable payment becomes `REVIEW_REQUIRED` | Replenish and retry, or refund |
| Product/variant discontinued | Payment cannot become order | Intent snapshot remains valid | Fulfill if physical inputs exist |
| Price/SKU changed | Payment cannot become order | Intent price/SKU remain authoritative | No manual action normally needed |
| Missing design/artwork | Entire transaction rolls back | `REVIEW_REQUIRED` with affected design/assets | Repair storage or refund; never substitute blank |
| Storage outage | Design lookup fails and webhook retries forever | Payment receipt persists; fulfillment waits | Restore storage and retry reconciliation |
| Stripe/intent mismatch | Generic processing failure | `REVIEW_REQUIRED` / `SNAPSHOT_MISMATCH` | Security/operations investigation |
| Duplicate event | Existing order returned | Existing payment/order returned or processing resumed | None |
| Concurrent event | Unique violation may be recovered indirectly | Serialized payment reconciliation | None |
| Order write failure | All records roll back | Order rolls back; payment remains `RECEIVED` | Automatic retry |
| Refund required | No workflow | Explicit `REFUND_REQUIRED` | Future server-side Stripe refund, then verified refund event |

## Admin workflow

Add a “Payment review” queue alongside orders. It must be protected by the existing admin authentication and CSRF controls.

List fields:

- internal payment reference
- paid timestamp
- customer name/email
- amount and currency
- status and review reason
- age in review
- linked order number, if any

Detail fields:

- masked Stripe Checkout Session and Payment Intent IDs
- all immutable checkout-intent items
- quantities and paid prices
- shipping/billing snapshots
- custom design snapshot, asset checksums, and artwork availability
- current inventory comparison
- current product/variant diagnostic status
- timeline of PaymentEvents and admin resolution actions

Minimum actions:

- **Retry reconciliation:** reruns the same server-side validations and conditional inventory transaction. No browser values are accepted.
- **Mark refund required:** records an audited decision and reason. It does not claim a refund occurred.
- **Acknowledge/manual note:** append-only operational note with admin subject and timestamp.

Future action:

- **Issue refund:** server-side Stripe call using the stored Payment Intent, with its own idempotency key. `REFUNDED` is set only after direct Stripe verification or a signed refund event.

Admins must not silently substitute variants, designs, or blank products. Any customer-approved substitution should create a new explicit order snapshot and audit event.

## Observability

Use structured logs with:

- `eventName`
- `correlationId`
- `checkoutIntentId`
- `paymentRecordId`
- masked Stripe IDs
- Stripe event ID
- order ID/number when available
- state transition
- safe failure code
- duration and attempt number

Do not log customer addresses, artwork storage keys, Stripe secrets, database URLs, raw Stripe objects, or stack traces containing infrastructure details.

Recommended events:

- `checkout_intent.created`
- `stripe_session.created`
- `stripe_session.link_failed`
- `stripe_webhook.verified`
- `payment_record.received`
- `payment_reconciliation.review_required`
- `payment_reconciliation.order_created`
- `payment_reconciliation.retry_failed`
- `payment_reconciliation.refund_required`
- `payment_reconciliation.refunded`

Metrics:

- count of `SESSION_CREATED` intents without payment after expiration
- count of paid records by status
- age of oldest `RECEIVED` and `REVIEW_REQUIRED` record
- webhook processing latency and retry count
- duplicate/concurrent event count
- inventory-conflict count
- design/artwork failure count
- refund-required and refunded totals

Alerts:

- verified payment not `ORDER_CREATED`, `REVIEW_REQUIRED`, or `REFUND_REQUIRED` within 5 minutes
- `RECEIVED` older than 10 minutes
- any `REVIEW_REQUIRED` older than the operational SLA
- repeated webhook 5xx responses
- any snapshot/amount mismatch
- database or storage outage during paid reconciliation
- refund required but not verified refunded within the refund SLA

A scheduled reconciliation job should inspect stale `SESSION_CREATED` intents and query Stripe server-side. It is a recovery mechanism, not a replacement for webhooks.

## Migration strategy

### Phase 1: shadow persistence

1. Add enums and `CheckoutIntent`, `PaymentRecord`, and expanded `PaymentEvent` fields additively.
2. Keep current order/payment fields and current webhook path active.
3. Persist a checkout intent before new Stripe Sessions and include only the opaque intent ID, snapshot hash/version, and correlation ID in metadata.
4. Backfill existing paid orders into intents/payment records using immutable order data and Stripe IDs.
5. Add read-only admin visibility and metrics for shadow records.

Rollback: stop creating new intent records and continue the current sandbox flow. Existing additive tables remain inert. Never delete payment records during rollback.

### Phase 2: durable receipt first

1. Change webhook processing so transaction 1 always persists the verified payment before fulfillment reconciliation.
2. Run the new fulfillment reconciler after receipt.
3. Keep legacy order creation comparison/audit instrumentation temporarily, but do not let it erase the payment record.
4. Add review queue and retry action.
5. Run concurrency and failure-injection tests in an isolated database.

Rollback: disable automatic reconciliation but continue persisting verified payments. This is the safe rollback mode; do not return to a path that can erase payment truth.

### Phase 3: operational activation

1. Make `PaymentRecord` authoritative for payment status.
2. Add scheduled reconciliation for stale intents and received payments.
3. Add alerts, runbooks, and refund-required workflow.
4. Remove legacy `PaymentEvent -> Order` assumptions after all readers migrate.
5. Only then consider live Stripe configuration.

Rollback: pause Stripe Session creation and automatic order reconciliation while leaving webhook receipt persistence active. Existing payments remain visible and recoverable.

## Test plan

### Unit tests

- checkout snapshot canonicalization and hash stability
- browser price/totals cannot enter a checkout intent
- Stripe/intent comparison for identity, quantity, currency, and totals
- product, variant, SKU, and price mutations after intent do not invalidate the paid snapshot
- inventory/design/artwork failures map to exact review reasons
- state transition table rejects invalid or backwards transitions
- refund-required cannot become refunded without verified provider evidence

### Integration tests with isolated PostgreSQL

- normal payment creates one payment, order, items, event, and one inventory decrement
- insufficient inventory commits payment and review state but no order/decrement
- inactive product/variant and changed SKU/price still create the intended order when fulfillable
- duplicate webhook delivery is idempotent
- concurrent deliveries create one payment, one order, and one decrement
- failure after payment receipt but during order creation leaves `RECEIVED` and retries successfully
- database failure before receipt returns retryable response and later succeeds
- missing design/artwork creates review without blank substitution
- malformed metadata creates a recovered review record
- review retry succeeds after inventory replenishment
- refund-required transition is audited
- all unique Stripe constraints are exercised under concurrency

### Stripe sandbox contract tests

- Session metadata contains only approved intent identity/hash fields
- Checkout Session amount and items match the stored intent
- webhook uses raw-body signature verification and direct retrieval
- delayed and retried webhooks reconcile the same intent

### E2E tests

- blank product: cart -> checkout -> Stripe test payment -> verified order
- customized product: immutable design snapshot survives payment and reaches order
- payment with induced inventory conflict appears in admin review, not orders
- admin replenishes inventory and retries into one order
- customer success page shows verified payment/review status without claiming fulfillment
- refund-required record never displays “refunded” until verified

## Invariants to enforce

1. A Stripe-paid Session maps to exactly one `PaymentRecord`.
2. A `PaymentRecord` maps to at most one `Order`.
3. An `Order` is created from one immutable `CheckoutIntent` snapshot.
4. Inventory decrements exactly once and only in the order-creation transaction.
5. A fulfillment failure never deletes or rolls back the payment receipt.
6. Stripe metadata locates an intent but never replaces the persisted snapshot.
7. Current catalog price or SKU never rewrites an already-paid snapshot.
8. A customized line can never be silently converted to a blank line.
9. Duplicate and concurrent webhooks are safe.
10. `REFUNDED` requires verified Stripe evidence.

## Recommended implementation sequence

1. Add the additive intent/payment/event schema and state-transition domain module.
2. Persist immutable checkout intents before Stripe Session creation.
3. Add Stripe-to-intent comparison and durable receipt transaction.
4. Refactor order creation into an idempotent fulfillment reconciler.
5. Add admin review/retry/refund-required workflow.
6. Add scheduled reconciliation, metrics, alerts, and runbooks.
7. Complete isolated concurrency, failure-injection, and E2E testing before live payments.
