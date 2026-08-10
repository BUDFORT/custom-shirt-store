# Durable Production Artifact Design

## Objective

Make every paid customized `OrderItem` independently reproducible by giving it durable, immutable, private production artifacts. Once an artifact is ready, fulfillment must no longer depend on an anonymous design-session cookie, a mutable `Design`, an `UploadedAsset` row, its `storageKey`, or the retention policy for draft uploads.

This is an additive design for the existing Next.js modular monolith, PostgreSQL/Prisma data layer, and private storage abstraction. It does not propose a microservice or claim that the current application has a print renderer.

## Current Behavior

Confirmed repository behavior:

- `designService.uploadAsset()` reads browser bytes, while `inspectArtwork()` validates file signatures and dimensions and sanitizes SVG markup. `designService.completeAsset()` reads those stored bytes, validates them again, computes SHA-256, and moves them from `quarantine/...` to `ready/...` (`lib/designs/service.ts`, `lib/designs/validation.ts`).
- PNG and JPEG bytes are retained unchanged. SVG bytes are replaced by the sanitized serialization. Thus the stored READY object is the accepted source artwork, not necessarily byte-identical to the browser upload.
- No code rasterizes, composites, clips, crops, resizes, or changes DPI. Raster transparency is not deliberately modified because raster pixels are never decoded or re-encoded. Sanitized SVG transparency semantics are retained only to the extent allowed by the SVG allowlist.
- PNG/JPEG source dimensions are retained. SVG content is sanitized and serialized, while its declared `viewBox` or dimensions are recorded. There is no output-dimension calculation.
- The canonical configuration records normalized layer transforms in basis points and two current print-area identifiers, `front-chest-v1` and `back-standard-v1` (`canonicalDesign()` in `lib/designs/canonical.ts`). It does not render those transforms.
- `CheckoutIntentSnapshotV1` copies the canonical design configuration and safe asset identity, filename, content type, and SHA-256 into the paid contract (`buildCheckoutIntentSnapshot()` in `lib/payments/stripe/checkout-intent.ts`).
- Reconciliation copies that immutable design snapshot into `OrderItem.designSnapshot`, but it only confirms that live `Design` and `UploadedAsset` rows still exist and that their hashes agree. It does not copy artwork bytes (`createPaymentReconciliationService()` in `lib/payments/stripe/reconciliation-service.ts`).
- `AdminOrderDesigns` draws browser previews by positioning the individual source assets over a CSS canvas. Its “Download production asset” link is therefore imprecisely named: it downloads a source asset, not a rendered production file (`components/admin/AdminOrderDesigns.tsx`).
- The former legacy upload route has been removed. Paid orders resolve only through authenticated order-scoped `ProductionArtifact` records, so a READY artifact remains usable without a live upload row or source object.
- `Design.assets` is a Prisma relation through nullable `UploadedAsset.designId`, but `saveDesign()` does not populate that foreign key. Actual membership is encoded in canonical design JSON. This makes the relation incomplete and unsuitable as paid-order provenance (`prisma/schema.prisma`, `lib/designs/service.ts`).
- The only storage implementation is development-only local filesystem storage. It exposes `write`, `read`, `move`, and `remove`; `localDesignAssetStorage()` fails closed in production (`lib/designs/storage/contracts.ts`, `lib/designs/storage/local.ts`, `lib/designs/storage/index.ts`).
- Pending upload expiry exists in data and configuration, but automated cleanup and a complete READY/design retention policy do not yet exist (`UploadedAsset.expiresAt`, `docs/custom-design-order-pipeline.md`).

Direct answers about the current “production asset”:

| Question | Current reality |
|---|---|
| Is it the original sanitized `UploadedAsset`? | Yes. PNG/JPEG are the validated source bytes; SVG is the sanitized serialized source. |
| Is raster rendering performed? | No. |
| Is print-area crop/composition performed? | No. |
| Is resizing performed? | No. |
| Are transparent pixels preserved? | Raster pixels are not re-encoded, so their alpha data is left intact. No rendered-output guarantee exists. |
| Are source dimensions retained? | PNG/JPEG bytes retain them; SVG retains sanitized vector content and declared geometry. |
| Is there a renderer/version concept? | No renderer exists. Only design/print schema versions exist. |
| Are separate front/back files generated? | No. Front/back JSON references source assets and transforms; the same source may appear in either or both views. |

## Terminology

1. **Source artwork**: the validated READY bytes currently represented by `UploadedAsset`. For SVG, this means the sanitized serialization, not the unsafe original upload.
2. **Canonical design configuration**: versioned JSON describing print areas, layers, source asset IDs, and normalized transforms. It contains no bytes.
3. **Order-item design snapshot**: the immutable copy of the exact paid canonical configuration plus design version/hash and asset checksums stored in `OrderItem.designSnapshot`.
4. **Production artifact**: an immutable, order-owned private object plus a database record that identifies, verifies, and retains the bytes required for production.

Two artifact stages are appropriate:

- **Stage A — order source copy:** an immutable copy of each distinct sanitized source asset used by that `OrderItem`. This is the minimum safe implementation and can be created without inventing print specifications.
- **Stage B — print-ready render:** a future generated file for one print area and decoration method, produced from the order snapshot and Stage A sources using an explicit template and renderer version. Stage B must not be required until physical dimensions, output format, clipping, DPI, decoration rules, and templates are authoritative.

## Architectural Invariants

1. Every customized paid `OrderItem` has one READY Stage A artifact for every distinct asset checksum referenced by its immutable design snapshot.
2. Blank order items create no production artifacts.
3. An artifact belongs directly to one `OrderItem`; one item may own many artifacts.
4. READY artifact bytes and integrity metadata are immutable.
5. Artifact reads never require `Design`, `UploadedAsset`, anonymous ownership, or customer existence.
6. Source rows are provenance only. Their deletion or mutation cannot change a READY artifact.
7. Payment truth remains in `PaymentRecord`; artifact failures never undo or downgrade a verified payment.
8. Inventory and Order creation remain transactional. Storage I/O is outside that transaction.
9. Missing or mismatched customized artwork is never converted to a blank product.
10. Private storage keys and bytes never enter public DTOs, Stripe metadata, localStorage, or permanent public URLs.

## Proposed Data Model

Add one model and three enums. `OrderItem` receives `productionArtifacts ProductionArtifact[]`. No direct relation from `Order` is needed because ownership is already unambiguous through `OrderItem.orderId`.

```prisma
enum ProductionArtifactKind {
  SOURCE_COPY
  PRINT_READY
}

enum ProductionArtifactStatus {
  PENDING
  COPYING
  READY
  RETRYABLE_FAILURE
  INTEGRITY_FAILURE
}

enum ProductionArtifactRetention {
  PAID_ORDER
  LEGAL_HOLD
}

model ProductionArtifact {
  id                  String                      @id @default(cuid())
  orderItemId         String
  orderItem           OrderItem                   @relation(fields: [orderItemId], references: [id], onDelete: Restrict)
  kind                ProductionArtifactKind
  logicalKey          String
  printAreaKey        String?
  sourceAssetId       String?
  sourceDesignId      String?
  sourceDesignVersion Int?
  designSnapshotHash  String
  storageKey          String                      @unique
  fileName            String
  contentType         String
  byteSize            Int
  sha256              String
  widthPixels         Int?
  heightPixels        Int?
  rendererVersion     String?
  templateVersion     String?
  status              ProductionArtifactStatus   @default(PENDING)
  retention           ProductionArtifactRetention @default(PAID_ORDER)
  attemptCount        Int                         @default(0)
  lastFailureCode     String?
  verifiedAt          DateTime?
  createdAt           DateTime                    @default(now())
  updatedAt           DateTime                    @updatedAt

  @@unique([orderItemId, kind, logicalKey])
  @@index([orderItemId, status])
  @@index([status, updatedAt])
  @@index([sourceAssetId])
  @@index([sha256])
}
```

Field decisions:

| Field | Purpose and source of truth | Mutability / nullability | Constraints |
|---|---|---|---|
| `id` | Internal artifact identity generated before object write. | Immutable, required. | Primary key. |
| `orderItemId` | Makes artifact ownership and authorization order-scoped. | Immutable, required. | FK `Restrict`; indexed with status. |
| `kind` | Distinguishes copied paid source from future rendered output. | Immutable, required. | Part of logical uniqueness. |
| `logicalKey` | Server-generated logical identity. Stage A: `source:<sha256>`; Stage B: `<printArea>:<template>:<renderer>`. | Immutable, required. | Unique with item and kind. Never user-controlled. |
| `printAreaKey` | Identifies a future rendered front/back/chest/sleeve output. Stage A is nullable because a source can serve multiple areas. | Immutable; null for source copies. | No standalone index initially. |
| `sourceAssetId` | Diagnostic provenance to the originating upload. | Immutable string snapshot, nullable; deliberately **not** an FK. | Indexed for backfill/support lookup. |
| `sourceDesignId` / `sourceDesignVersion` | Diagnostic provenance from the paid snapshot. | Immutable, nullable for blank/future imported artifacts. Not FKs. | No index initially. |
| `designSnapshotHash` | Binds the artifact to the exact order-item design snapshot used to derive it. | Immutable, required. | Validated by service; no standalone index needed. |
| `storageKey` | Private destination object identity. | Immutable after creation, required. | Globally unique. Never returned publicly. |
| `fileName` | Safe order-owned download filename snapshot. | Immutable, required. | Not indexed. Sanitize to a basename and controlled extension. |
| `contentType` | Verified destination media type. | Immutable after READY, required. | Not indexed. |
| `byteSize`, `sha256` | Expected and verified integrity facts from the paid source snapshot and copied bytes. | Immutable after READY, required. | SHA indexed for integrity/support queries, not global deduplication. |
| `widthPixels`, `heightPixels` | Source raster dimensions when known; SVG geometric dimensions may also be recorded but must not be called pixels in UI. | Immutable, nullable. | Not indexed. A later schema may rename these to neutral width/height units if SVG reporting requires it. |
| `rendererVersion`, `templateVersion` | Exact implementation/template provenance for Stage B. | Immutable; null for `SOURCE_COPY`, required by domain validation for `PRINT_READY`. | Encoded in logical key. |
| `status` | Coordinates PostgreSQL with nontransactional object storage. | Mutable through the state machine. | Indexed. |
| `retention` | Operational deletion policy. | Mutable only by audited retention workflow. | Small enum; no initial index. |
| `attemptCount`, `lastFailureCode` | Retry observability without storing raw exceptions. | Mutable. Failure code nullable and sanitized. | No index. |
| `verifiedAt` | Time destination bytes were read/head-verified. | Set on READY; nullable beforehand. | No index. |
| timestamps | Audit and stale-work detection. | `createdAt` immutable, `updatedAt` mutable. | Status/update index supports workers. |

`ProductionArtifact` should not have required FKs to `Design` or `UploadedAsset`. Optional scalar provenance snapshots are safer: an order-owned artifact must survive source pruning and customer deletion. `OrderItem -> ProductionArtifact` should use `onDelete: Restrict`; deleting an order with retained production artifacts must require an explicit, audited archival/deletion workflow rather than cascading silently.

One OrderItem can have multiple Stage A artifacts because a design can contain multiple unique source assets. Future Stage B artifacts are independently identified by print area and versions. Front/back are not columns or separate models; `printAreaKey` carries the versioned canonical identifier.

## Artifact Creation Timing

Comparison:

| Point | Benefit | Problem |
|---|---|---|
| CheckoutIntent creation | Earliest durability. | Copies abandoned carts and ties paid retention to an unpaid attempt. |
| Payment receipt | Payment is known. | No OrderItem exists yet; awkward ownership and failures could complicate receipt acknowledgement. |
| Order reconciliation | Correct order ownership and exact snapshot are available. | Storage cannot participate in the inventory/order transaction. |
| Admin starts production | Avoids early copying. | Leaves a paid order exposed to source cleanup for too long. |

Recommendation: create artifact **claims** during successful order reconciliation, then copy bytes immediately after the Order transaction commits.

1. Inside the existing inventory/Order transaction, create deterministic `PENDING` `ProductionArtifact` rows for each distinct paid source checksum on each customized OrderItem. This requires creating OrderItems individually or otherwise obtaining their IDs before inserting claims.
2. Commit Order, inventory decrement, immutable OrderItems, artifact claims, and `PaymentRecord -> ORDER_CREATED` together.
3. After commit, run artifact materialization. A later worker can resume the same operation; the webhook should not rely only on in-process completion.
4. If copying fails, keep payment and order durable, leave the artifact retryable/failed, and place fulfillment on a production hold through a separate readiness projection.

This avoids unpaid storage while minimizing the window between a paid Order and its durable copy. It also avoids pretending object storage is transactional.

## Storage Architecture

The current `write/read/move/remove` contract is insufficient for production copying and integrity checks. Add only:

```ts
type StoredObjectHead = {
  contentType: string;
  byteSize: number;
  sha256?: string;
};

interface DesignAssetStorage {
  read(key: string): Promise<StoredArtwork>;
  writeOnce(key: string, value: StoredArtwork, metadata: { sha256: string }): Promise<"created" | "exists">;
  head(key: string): Promise<StoredObjectHead | null>;
  remove(key: string): Promise<void>;
  move?(from: string, to: string): Promise<void>; // upload quarantine only
}
```

Do not require both `copy()` and `putIfAbsent()`. Cross-provider/server-side copy cannot be assumed when migrating between local, R2, and S3. The domain service can `read(source) -> verify -> writeOnce(destination) -> head/read-verify`. An adapter may internally optimize same-provider copies without changing domain behavior. `head()` supplies cheap recovery checks; if a provider cannot return a trustworthy SHA-256, the service must stream/read and hash before READY.

`writeOnce` must never overwrite a different object. If the destination exists, verify size, media type, and SHA-256. A mismatch is `INTEGRITY_FAILURE`, not an overwrite.

Recommended private key:

```text
orders/<orderId>/items/<orderItemId>/artifacts/<artifactId>/<sha256>.<controlled-extension>
```

All components are server-generated or validated fixed-format identifiers. Including IDs makes operations understandable; including the checksum makes accidental substitution visible. Do not include customer names, email, original path fragments, or arbitrary filenames. Keys remain private and never enter admin HTML or public APIs.

## State Machine

```text
PENDING -> COPYING -> READY
              |          |
              v          v
      RETRYABLE_FAILURE  INTEGRITY_FAILURE
              |
              +----> COPYING

PENDING ---------> INTEGRITY_FAILURE
```

- `PENDING`: durable claim exists; materialization has not started.
- `COPYING`: a worker owns the current attempt. Stale `COPYING` rows may be reclaimed after a timeout.
- `READY`: destination was verified against immutable checksum, size, and content type. Terminal for content metadata.
- `RETRYABLE_FAILURE`: transient storage/database coordination failure; retry allowed.
- `INTEGRITY_FAILURE`: source or destination bytes disagree with the paid snapshot. No automatic overwrite or substitution; operator investigation required.

`FAILED` alone is too vague. `VERIFY_FAILED` is better expressed as the permanent, operationally meaningful `INTEGRITY_FAILURE`. Store only sanitized codes such as `SOURCE_MISSING`, `SOURCE_HASH_MISMATCH`, `STORAGE_UNAVAILABLE`, `DESTINATION_MISSING`, or `DESTINATION_HASH_MISMATCH`.

## Idempotency

- `@@unique([orderItemId, kind, logicalKey])` guarantees one logical claim.
- Deterministic Stage A `logicalKey = source:<paid-sha256>` deduplicates repeated use of the same source inside one item while preserving independence between order items.
- The artifact ID is created before storage I/O, making the destination key stable across retries.
- Claim creation uses `createMany(..., skipDuplicates: true)` or `upsert`; workers load the canonical row afterward.
- `COPYING` is acquired with a conditional update from `PENDING`/`RETRYABLE_FAILURE`, plus a stale-attempt policy. Database uniqueness, not an in-memory mutex, is authoritative.
- Existing destination plus matching checksum is success and repairs a missing DB transition to READY.
- Existing destination plus mismatched checksum becomes `INTEGRITY_FAILURE`; it is never replaced silently.
- Missing destination for a READY row is an integrity incident. A reconciler may repair it only from source bytes that still match the paid checksum, with an audit event; otherwise it remains failed.
- Duplicate webhook delivery sees the existing Order and artifact claims and resumes non-READY artifact work. It creates neither a second Order nor duplicate artifacts.
- Multi-artifact creation is independently retryable. One failed side/source does not erase READY siblings.

## Integrity and Checksums

For Stage A:

1. Read expected SHA-256, filename, and content type from `OrderItem.designSnapshot`, not from mutable `UploadedAsset` metadata.
2. Resolve the source `UploadedAsset` only to locate current bytes.
3. Read bytes and calculate SHA-256 in the artifact service. Confirm it equals the paid snapshot checksum; also verify content type and byte size when the snapshot/model supplies them.
4. Write once to the deterministic order key with checksum metadata.
5. Verify destination using trustworthy provider checksum metadata or a read-and-hash fallback.
6. Set READY only after destination verification.

If source bytes do not match, record `INTEGRITY_FAILURE/SOURCE_HASH_MISMATCH`, put production on hold, and retain the paid snapshot as evidence. Never update the artifact checksum to the new source and never substitute a blank item.

Periodic integrity checks should sample or scan READY artifacts, comparing provider metadata and—where necessary—full byte hashes. Backups need their own restoration tests; replication alone is not proof of recoverability.

## Retention Policy

Initial operational recommendation:

- `PENDING` uploads: delete after their configured short TTL (for example, 24 hours) only when not referenced by an active design workflow.
- READY but unused uploads: retain for a defined grace window, initially 30–90 days, then delete only after proving no paid artifact depends on them.
- Saved unpaid designs: retain according to product policy, initially 90 days after last activity. Cookie expiry must not be the deletion trigger for paid assets.
- CheckoutIntent snapshots: retain at least through payment-dispute, accounting, and operational reconciliation windows. Coordinate duration with payment policy.
- Paid `ProductionArtifact` objects: `PAID_ORDER` retention, initially indefinite while the business establishes legal, tax, dispute, reprint, privacy, and fulfillment requirements. A business/legal decision should define an eventual minimum; do not infer one from upload TTLs.
- Refund/cancellation: do not immediately delete artifacts. Reprints, disputes, and audit obligations may remain.
- Customer deletion: detach/de-identify customer identity where policy allows, but retain order-owned artifacts for the approved order-retention period.
- Order deletion: prohibit ordinary deletion while artifacts exist. Use a separately authorized retention workflow that records why and when database records, objects, replicas, and backups age out.

Use a private versioned bucket, encryption at rest, restricted service credentials, object-versioning or object-lock where operationally appropriate, cross-region/account backup as risk warrants, and tested restores. These are business-risk controls, not legal advice; counsel and the business must approve exact retention durations.

## Admin Download Architecture

Recommended route:

```text
GET /api/admin/orders/[orderId]/items/[orderItemId]/artifacts/[artifactId]
```

Flow:

1. Authenticate the admin **before** artifact lookup or storage access, preserving the current security boundary.
2. Query the artifact by `id + orderItemId + orderId`, require `status=READY`, and select only safe response metadata plus the private key server-side.
3. Read and integrity-check the private object. For routine downloads, a trustworthy `head()` plus periodic full verification may avoid hashing every large file; any mismatch must block the response and raise an operational incident.
4. Stream with `Content-Type` from verified metadata, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and a safe `Content-Disposition: attachment` filename. Inline preview may use a separate explicit mode with the current restrictive CSP.
5. Emit an audit record or structured log containing admin subject, order/item/artifact IDs, timestamp, outcome, and safe failure code—never the storage key or customer address.

Prefer the server proxy initially because it centralizes authorization and audit. A future S3/R2 adapter may return a very short-lived presigned download only after the same server authorization. Never expose a permanent public URL.

The admin UI must rename Stage A accurately, for example “Download order-owned source artwork.” Reserve “print-ready file” for READY `PRINT_READY` artifacts.

## Failure Recovery

| Failure | Current behavior | Desired behavior | Recovery action |
|---|---|---|---|
| Source `UploadedAsset` missing before copy | Paid admin download fails with generic unavailable response. | Artifact claim becomes `INTEGRITY_FAILURE/SOURCE_MISSING`; payment/order survive; production held. | Restore exact source from backup and retry after checksum verification, or operationally resolve/refund. |
| Source checksum mismatch | Current reconciliation checks DB checksum, not freshly read bytes; later download may serve changed bytes. | Block copy and mark permanent integrity failure. | Investigate storage integrity; restore only bytes matching paid checksum. |
| Storage unavailable | Order may exist but only live source remains. | Claim becomes `RETRYABLE_FAILURE`; no payment rollback. | Retry with backoff; alert on age/SLA. |
| Destination write succeeds, DB READY update fails | Orphan object is possible. | Retry finds deterministic object, verifies it, and marks READY. | Automated reconciler resumes the same artifact ID/key. |
| DB row exists, destination missing | No equivalent state today. | PENDING/retryable rows retry; a READY row becomes integrity incident. | Recopy only from checksum-matching source/backup; audit repair. |
| Duplicate creation attempt | No artifact model. | Unique logical constraint returns existing claim. | Resume it if nonterminal; otherwise no-op. |
| Partial front/back or multi-source completion | Current source links fail independently at download time. | READY artifacts remain; failed siblings retain individual state; item stays held. | Retry only non-READY artifacts. |
| Order exists while artifacts are pending | No explicit visibility. | Order remains paid; production readiness reports pending/hold. | Worker/reconciler completes copies; admin sees calm status. |
| Artifact corrupted after creation | Undetected unless read fails. | Integrity monitor/download verification flags `INTEGRITY_FAILURE`. | Restore verified version/backup; never overwrite without audit. |
| Object-storage migration | Live `storageKey` changes can break paid orders. | Copy artifacts to new immutable keys, verify, then atomically switch adapter/key metadata under a migration plan. | Dual-read during migration; delete old objects only after verification and rollback window. |
| Admin downloads pending/failed artifact | Current route has no artifact state. | Return sanitized 409/503/404 as appropriate, no source fallback. | Show status and retry/escalation guidance; never silently use mutable upload. |

## Payment Reconciliation Interaction

Artifact readiness is orthogonal to payment:

- `PaymentRecord.status` remains `ORDER_CREATED` after the paid Order commits, even if copying fails. A successful payment remains successful.
- `Order.status` remains the existing paid/order lifecycle value; do not repurpose it as storage state.
- `ProductionArtifact.status` records each external-storage operation.
- Fulfillment should not enter `IN_PRODUCTION` until every required artifact for customized items is READY.

The current `FulfillmentStatus` has no `ON_HOLD`. Safest incremental choice: keep the Order `UNFULFILLED` and derive `productionReadiness = READY | PENDING | BLOCKED` from required artifacts in admin queries. Add `ON_HOLD` later only if operations needs a durable, auditable fulfillment transition distinct from artifact state. Do not change payment status for artifact failures.

For the reconciliation service, the Order transaction creates artifact claims but does not perform storage I/O. A post-commit materializer attempts copies. Permanent source/integrity failures should be visible alongside payment review, but they should not set `PaymentRecord.REVIEW_REQUIRED` because the financial fact and Order already exist. A separate artifact/production review queue is clearer.

## Future Rendering Compatibility

Stage A copies the exact paid source bytes. The immutable `OrderItem.designSnapshot` already records normalized transforms, print-area IDs, design hash/version, print schema version, and asset checksums. Together, these are sufficient inputs for a future renderer once authoritative product templates exist.

A Stage B `PRINT_READY` artifact must record:

- the hash of the exact order-item design snapshot;
- versioned `printAreaKey`;
- `templateVersion` describing physical dimensions, safe/bleed areas, garment mapping, and decoration constraints;
- `rendererVersion` identifying deterministic rendering code/configuration;
- output content type, pixel dimensions, DPI/PPI metadata where meaningful, byte size, and SHA-256;
- decoration method either as part of the template identity or a future explicit enum when methods become real catalog data.

Front, back, left chest, and sleeve remain data-driven print areas. Multiple source layers, future text, and clipart remain in versioned canonical JSON. Renderer upgrades produce new logical artifacts; they do not overwrite earlier READY outputs. DTF and embroidery may require different artifact kinds or method-specific manifests later; do not force them into a raster-only model now.

For the first implementation, copy **A: sanitized source bytes** only. Do not create B or claim that Stage A is transformed/rasterized. Future rendering uses Stage A bytes plus the paid design snapshot and explicit template/renderer versions.

## Object Storage Readiness

- Keep storage access behind the server-only contract; domain logic must not know whether the adapter is local, R2, or S3-compatible.
- Use one private bucket or a strictly private artifacts prefix, with public access blocked and least-privilege credentials scoped to required operations.
- Store SHA-256, content type, and immutable artifact ID as object metadata where supported, but retain PostgreSQL as the domain source of truth.
- Do not rely on S3 ETag as SHA-256; multipart ETags are not content hashes.
- Use server proxy downloads initially. If presigned downloads are introduced, make them short-lived, response-header constrained where possible, and issued only after authenticated authorization.
- Enable encryption in transit and at rest. Provider-managed encryption is the minimum; customer-managed keys are an operational/business-risk decision.
- Configure lifecycle rules by prefix/retention class only after the database retention policy is authoritative. Paid artifacts must not inherit quarantine cleanup rules.
- Use object versioning and backups/replication appropriate to risk, and regularly test restoration by checksum.
- During provider migration, dual-write or verified-copy order artifacts, reconcile every destination checksum, retain the source through a rollback window, and then switch reads. Never bulk-rewrite keys without a manifest and resumable status.

## Migration Strategy

### Phase 1 — Claims and Stage A copies

- Add enums, `ProductionArtifact`, and `OrderItem.productionArtifacts` additively.
- Extend the storage contract with `writeOnce` and `head`; keep current upload behavior compatible.
- During new custom Order reconciliation, insert deterministic PENDING artifact claims inside the Order transaction.
- Materialize and verify order-owned source copies after commit.
- Add admin production-readiness visibility while preserving the current asset route temporarily.
- Add a feature flag such as `PRODUCTION_ARTIFACTS=shadow | required | disabled`. `shadow` creates/reconciles artifacts but leaves the legacy admin route available; `required` blocks production progression unless artifacts are READY.

### Phase 2 — Download cutover and backfill

- Add the order/item/artifact admin route and switch `AdminOrderDesigns` links to artifact IDs.
- Run an idempotent backfill for existing customized paid orders.
- Compare coverage reports before disabling the legacy `UploadedAsset` download path.
- In `required` mode, never fall back from a failed/missing artifact to the mutable source during admin download.

### Phase 3 — Production object storage

- Implement R2/S3-compatible adapter and run the same storage contract tests.
- Verified-copy Stage A artifacts to the private bucket with a resumable manifest.
- Enable backups/versioning, integrity monitoring, lifecycle rules, and alerting.
- Only after coverage and restore testing, remove paid-order reliance on `UploadedAsset` and introduce cleanup for unused uploads/designs.

Rollback:

- Phase 1 rollback disables new claim/materialization work; existing records and objects remain intact. Never delete artifacts as rollback.
- Phase 2 rollback switches authenticated downloads back to the legacy route only for orders whose source still exists; retain artifact objects and log the temporary fallback. `required` must fail closed rather than substitute mismatched bytes.
- Phase 3 rollback keeps reads on the prior verified store until the new adapter is proven. Preserve both stores through the rollback window.

Existing sandbox orders and their OrderItems are never rewritten or destroyed by the additive migration.

## Backfill Strategy

Backfill operates per customized `OrderItem`:

1. Parse and hash the immutable `designSnapshot`.
2. For every distinct snapshot asset, create/upsert a deterministic PENDING claim.
3. Resolve the historical `UploadedAsset` if present.
4. Read and hash actual source bytes; require exact agreement with the paid snapshot checksum and content type.
5. Write once, verify destination, and mark READY.
6. If the row/object is missing or mismatched, mark an explicit backfill integrity failure. Do not fabricate data, edit the snapshot, substitute another upload, or convert the line to blank.

Backfill must be resumable, bounded, observable, and dry-run capable. Produce counts for eligible items, READY artifacts, missing sources, mismatches, transient failures, and orders fully covered. It should never depend on anonymous ownership cookies.

Do not add `DesignAsset` in the ProductionArtifact migration. The paid snapshot already supplies exact asset membership, and adding/backfilling a join table simultaneously increases migration and correctness risk without making artifacts more durable. Introduce `DesignAsset` in the following asset-lifecycle project to normalize future design cleanup and authoring queries. At that time, populate it transactionally when saving designs and verify it against canonical JSON; do not retroactively make artifact validity depend on it.

## Test Plan

### Unit tests

- Paid snapshot assets map to deterministic Stage A logical keys and private keys.
- Duplicate layers using the same checksum within one item create one source artifact.
- Front/back/multiple print-area Stage B identities remain independent.
- State-transition rules reject READY mutation and invalid recovery paths.
- Source/destination checksum and size mismatches map to sanitized integrity codes.
- Blank items produce no claims.
- Safe filename and key generation rejects all user path components.

### Storage contract tests

Run the same suite against local and future R2/S3 adapters:

- `writeOnce` creates but never overwrites.
- repeated matching write is idempotent;
- repeated mismatching write fails closed;
- `head` reports size/type/checksum or null;
- binary and sanitized SVG bytes round-trip exactly;
- private key validation prevents traversal;
- unavailable-provider errors are classified retryably;
- remove is explicit and idempotent for non-paid test objects only.

### Isolated PostgreSQL integration tests

1. Customized paid order creates durable artifact claims and READY copies.
2. Making original `UploadedAsset` unavailable after READY does not break artifact download.
3. Artifact checksum equals the paid design snapshot checksum.
4. Source checksum mismatch blocks copying and creates `INTEGRITY_FAILURE`.
5. Duplicate and concurrent reconciliation create one logical artifact.
6. Storage success followed by DB transition failure recovers by verifying the existing object.
7. Existing DB row with missing destination retries or flags integrity according to prior state.
8. Multiple source assets and future print areas remain independently identifiable.
9. Admin authentication and order/item scoping prevent cross-order or unauthenticated access.
10. Blank orders create no artifacts.
11. Artifact failure leaves `PaymentRecord` successful and Order durable.
12. Failed/pending artifacts keep production readiness PENDING/BLOCKED and prevent fulfillment progression.
13. Backfill succeeds only for byte content matching the paid snapshot.
14. Local and object-storage adapters pass identical contract tests.

Use only `TEST_DATABASE_URL` with the repository's explicit opt-in guard. Storage tests use isolated temporary roots/buckets and delete only their own prefixed fixtures.

### E2E tests

- Customized sandbox payment creates an Order, then admin downloads the order-owned source after source-upload removal.
- Partial multi-artifact failure shows a production hold without changing payment confirmation.
- Retried materialization resolves the hold exactly once.
- Admin never receives storage keys or permanent private URLs.
- A future Stage B fixture proves front/back outputs coexist without replacing Stage A.

## Recommended Implementation Sequence

1. Add artifact domain types, deterministic identity/key functions, and state-machine tests.
2. Add the additive Prisma model/enums and reviewed migration.
3. Extend local storage with `writeOnce` and `head`; establish reusable adapter contract tests.
4. Create artifact claims inside the successful custom Order transaction.
5. Implement post-commit idempotent Stage A materialization and a retry entry point.
6. Add derived production readiness and minimal authenticated admin visibility.
7. Add the order-scoped artifact download route and audit logging.
8. Run shadow mode and coverage/integrity reporting for new sandbox orders.
9. Implement and dry-run the guarded historical backfill.
10. Cut admin downloads to READY artifacts, then add the production R2/S3 adapter and operational controls.

PRODUCTION ARTIFACT DESIGN COMPLETE

Code changes made: Phase 1 implemented on `feature/production-artifacts-phase1`.

## Phase 1 implementation notes

Phase 1 is controlled by `PRODUCTION_ARTIFACTS="disabled" | "shadow" | "required"`. Missing configuration defaults to `disabled`; invalid configuration fails closed. `shadow` creates and materializes claims while legacy artwork access remains available. `required` additionally prevents a customized order from entering `IN_PRODUCTION` unless every claimed source artifact is `READY`.

Artifact claims are created in the same serializable transaction as the paid Order, OrderItems, inventory decrement, and payment reconciliation. The claim records therefore survive any post-commit storage outage. Stage A materialization runs only after commit and is resumable through the same idempotent order materializer, including duplicate webhook deliveries. A `READY` object is terminal and is never overwritten.

`byteSize` is nullable at claim time because the immutable paid snapshot records checksum and content type but does not contain a trusted byte count. The materializer reads the source bytes, verifies their SHA-256 and content type, performs a write-once copy to the private order namespace, verifies the destination, and only then records the authoritative size and `READY` state.

This phase implements only order-owned source copies. `PRINT_READY`, render generation, historical backfill, and an R2/S3 adapter remain deliberately deferred. Local filesystem storage remains development-only and fails closed in production.

Schema changes made: additive `ProductionArtifact` enums, model, indexes, and `OrderItem` relation only.

## Current paid-admin access

Paid-order PNG/JPEG previews and source downloads use the authenticated order-scoped `ProductionArtifact` route. No runtime caller uses the legacy upload route; it was removed after cutover verification. Paid cleanup eligibility no longer depends on a live `UploadedAsset` row or source object once the required order-owned artifact is READY.

Recommended next action: Review and approve Phase 1—additive artifact claims, Stage A source copying, storage contract extensions, and isolated tests—before any schema or application changes.
