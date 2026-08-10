# Asset Lifecycle and Cleanup Design

## Objective

Make draft custom-artwork ownership, relational membership, retention, cleanup, and storage recovery reliable without weakening the existing paid-order `ProductionArtifact` guarantee. This stays in the Next.js modular monolith with PostgreSQL/Prisma and the server-only storage contract.

## Current Reality

Repository evidence:

- `UploadedAsset.designId` is nullable and `Design.assets` is the corresponding one-to-many relation, but `saveDesign()` creates a `Design` without setting either (`prisma/schema.prisma`, `lib/designs/service.ts`). The canonical configuration is therefore the actual membership list.
- Canonical JSON contains `assetId` once per layer, plus transforms and print-area data (`lib/designs/canonical.ts`). A single asset can consequently appear in multiple designs and more than once in a design.
- `saveDesign()` canonicalizes, verifies caller-owned READY assets, hashes, and deduplicates `READY`/`LOCKED` designs, but performs its reads and `Design.create` outside one transaction and creates no relation rows (`lib/designs/service.ts`).
- A saved design is functionally immutable: there is no design-update route. Payment reconciliation changes `READY` to `LOCKED` and sets `lockedAt` only after a paid order transaction creates its items (`lib/payments/stripe/reconciliation-service.ts`).
- Initiation creates `PENDING`, a quarantine key, and `expiresAt = now + DESIGN_PENDING_ASSET_TTL_HOURS` (default 24, bounded 1–168); upload writes quarantine bytes; completion moves them to a random ready key, then updates the row to `READY` and clears expiry (`lib/designs/config.ts`, `lib/designs/service.ts`). Nothing acts when expiry passes.
- Local storage permits only server-derived `quarantine`, `ready`, and `orders/.../artifacts` keys and rejects traversal; it stores a payload plus `.type`, and `writeOnce` additionally stores `.sha256` (`lib/designs/storage/local.ts`). `move()` is two renames, so it can leave a split sidecar state.
- Checkout snapshots contain canonical design JSON and asset IDs, names, content types, and SHA-256 values. `OrderItem.designSnapshot` copies that immutable snapshot. The live design and READY asset rows are rechecked before order creation (`lib/payments/stripe/checkout-intent.ts`, `lib/payments/stripe/reconciliation-service.ts`).
- A `ProductionArtifact` claim retains scalar source provenance, while its READY order-owned bytes are independent. Materialization still requires the source to be READY until copying succeeds; it verifies source and destination hashes (`prisma/schema.prisma`, `lib/production-artifacts/service.ts`).
- Paid-order admin previews and downloads use authenticated READY `ProductionArtifact` `SOURCE_COPY` objects. The legacy admin artwork route has no runtime callers and is retained only pending a separate removal decision.

Answers to the audit questions:

1. Relational asset references today are only `UploadedAsset.designId`/`Design.assets` (not populated) and `ProductionArtifact.sourceAssetId` (a scalar, no FK). `OrderItem` has no asset relation.
2. `Design.configuration`, `CheckoutIntent.snapshot`, and `OrderItem.designSnapshot` reference asset IDs in JSON.
3. Yes; JSON permits it, while the nullable FK cannot represent it.
4. No code edits a configuration after creation; immutability is behavioral, not enforced by a database trigger.
5. A design becomes `LOCKED` in the successful payment/order transaction for customized lines.
6. Only PENDING assets receive expiry at initiation. READY clears `expiresAt`.
7. Expiry merely makes upload/complete return unavailable; no worker deletes the row or object.
8. PENDING has a quarantine payload (possibly absent); READY has a ready payload and `.type` sidecar; `writeOnce` objects also have `.sha256`. Partial moves can leave either source/destination and sidecars.
9. If move succeeds and Prisma update fails, DB remains PENDING with the old quarantine key while bytes may be at ready. If the second rename fails, bytes and type sidecar may split.
10. After every required paid `SOURCE_COPY` artifact is `READY`, source `UploadedAsset` bytes and its live row are no longer required for production. The legacy admin route is an explicit temporary exception until artifact-download cutover.
11. Keep immutable checkout/order snapshots and `ProductionArtifact` records for provenance; retain lightweight `Design` metadata conservatively. Source rows may be tombstoned after bytes are deleted.

## Lifecycle Terminology

Upload state is only `PENDING` or `READY` today. Keep it minimal: add `DELETING` and `DELETE_FAILED` only if rows are retained through deletion, and use an explicit `deletedAt` tombstone rather than an `EXPIRED` state. Expiry and retention eligibility are policy facts, not upload states. A temporary reconciliation result is an operational classification, not persisted state unless it needs retry scheduling.

`ProductionArtifact` remains separate: its `PENDING`, `COPYING`, `RETRYABLE_FAILURE`, `INTEGRITY_FAILURE`, and `READY` states are stronger paid-production evidence and must never be cascaded from source cleanup.

## Architectural Invariants

1. `DesignAsset` is the authoritative relational set of unique source assets for an immutable design; canonical JSON remains authoritative for layer transforms, ordering, and print areas.
2. A committed design has exactly the same unique asset-ID set in JSON and `DesignAsset`.
3. A READY source can belong to many designs. A `DesignAsset` never changes after its design is committed.
4. A cleanup decision is made only by one server-side eligibility service and revalidated in the claiming transaction.
5. Never delete a source required to materialize a non-READY paid artifact.
6. READY paid artifacts, their records, and paid snapshots survive source cleanup.
7. Expected hashes are immutable: reconciliation may repair placement/state, never rewrite a hash to accept different bytes.

## DesignAsset Model

Use an additive join with a composite primary key:

```prisma
model DesignAsset {
  designId  String
  assetId   String
  design    Design        @relation(fields: [designId], references: [id], onDelete: Restrict)
  asset     UploadedAsset @relation(fields: [assetId], references: [id], onDelete: Restrict)
  createdAt DateTime      @default(now())

  @@id([designId, assetId])
  @@index([assetId, designId])
}
```

Do not store `role`, `layerKey`, print area, or layer position initially. One source can occur in several layers; encoding placement in the join duplicates mutable-looking layout facts and complicates the required one-membership-per-asset invariant. If a future semantic role is independently queried, introduce a separate immutable layer table then—not a duplicate representation now. Keep `UploadedAsset.designId` through backfill and a verification period, but stop writing it; deprecate, then remove it in a later reviewed migration. `Restrict` forces cleanup to tombstone/remove joins only through an explicit policy, never accidentally through a cascade.

## Design Save Transaction

Future `saveDesign()` uses one serializable transaction:

1. Canonicalize input and derive distinct asset IDs.
2. Load/lock caller-owned READY assets, requiring hash, verified metadata, and no tombstone.
3. validate product/variant eligibility; calculate the design hash from canonical JSON and source hashes.
4. On hash collision, load the existing `READY`/`LOCKED` design and its `DesignAsset` set; return it only if its JSON and join set match exactly. Otherwise report an integrity incident.
5. Create the immutable `Design`, then `createMany` distinct `DesignAsset` rows.
6. Re-query/count or compare the set within the transaction; abort if it differs from extracted canonical IDs.

The transaction prevents cleanup from observing a READY unreferenced asset between validation and membership creation. Do not make deduplication transfer ownership: an existing same-owner design returns its existing immutable relationships; a different owner does not receive it merely because bytes hash alike.

## UploadedAsset Lifecycle

PENDING is initiated with a quarantine key and expiry. `uploadAsset()` may be idempotent only for exactly matching inspected bytes. `completeAsset()` should use a stable final key derived from immutable asset ID (not a newly random key on every retry): inspect, calculate hash, `writeOnce`/copy to destination, `head` or read-and-hash verify, then conditional `PENDING -> READY` DB update. Only then best-effort remove quarantine. A duplicate completion observes READY and verifies the same destination.

Keep `expiresAt` for PENDING. Add `readyAt`, `lastReferencedAt` (updated when a DesignAsset or relevant checkout is created), `deletionClaimedAt`, `deletedAt`, and `deleteFailureCode` only when implementation requires efficient policy/claims. Do not overload `updatedAt` as retention evidence.

## Retention Rules

Initial conservative policy (exact durations are configuration/business decisions):

| Situation | Rule |
|---|---|
| Expired PENDING, no membership | eligible after expiry plus short safety grace |
| READY never used | eligible after READY-unused grace (initially 30 days) |
| Referenced by unpaid Design | retain while design is within unpaid-design retention (initially 90 days since activity) |
| Referenced by several Designs | retain until every referencing design is eligible and no paid dependency remains |
| CheckoutIntent reference | retain through its expiry plus payment/reconciliation grace; a direct join is unnecessary initially if snapshots are queried safely |
| Order snapshot + any non-READY artifact | never delete; source is still repair/materialization input |
| Order snapshot + all required artifacts READY | source may be eligible after legacy admin route is cut over and other rules/grace pass |
| READY artifact | artifact retention is independently paid-order/legal-hold policy, initially indefinite |
| Abandoned anonymous design | expire by design policy, not cookie expiry alone |
| Future saved/customer design | policy may be longer; customer deletion detaches identity but does not erase paid provenance |

Direct CheckoutIntent/Order asset joins are not required for the first model: `DesignAsset` supplies draft membership; immutable snapshots plus `ProductionArtifact.sourceAssetId/status` cover paid safety. Eligibility must parse only validated snapshot versions and fail closed if a relevant record is malformed.

## Cleanup Eligibility

Implement one server-only `evaluateAssetDeletion(assetId, now)` service returning `eligible | blocked | incident` with reason codes. It must load the asset, its `DesignAsset` rows/design status/retention, relevant unexpired checkout snapshots, paid snapshots, and all artifacts by `sourceAssetId` in a consistent transaction.

Eligible requires: READY or expired PENDING; grace elapsed; no active DesignAsset/design; no live checkout protection; no nonterminal (`PENDING`, `COPYING`, `RETRYABLE_FAILURE`) or `INTEGRITY_FAILURE` paid artifact; no legal/operational hold; and no temporary legacy-admin dependency. Unknown JSON, missing expected records, storage uncertainty, or an integrity failure blocks deletion rather than guessing.

## Cleanup Worker

Expose a callable server command/service, not a scheduler vendor. Feature flags: `ASSET_CLEANUP=disabled|dry_run|enabled` and `ASSET_RECONCILIATION=disabled|dry_run|enabled`.

Use indexed keyset batches (for example `status, expiresAt, id` for PENDING and `status, readyAt, id` for READY candidates). In each bounded batch, transactionally claim an asset with a conditional update (`deletionClaimedAt IS NULL`, still candidate), then rerun eligibility/lock relevant rows. Claiming must be skip-locked or conditional-update based so workers cannot delete the same asset. Delete only server-derived keys; on success tombstone the row and remove bytes/sidecars; on storage failure clear claim and record a safe failure code/backoff. A DB failure after object deletion is recoverable through reconciliation; a storage outage is retryable. Emit counts, IDs only where access-controlled, reason codes, byte estimates, duration, and no keys/addresses/artwork.

## Storage/Database Reconciliation

Reconcile bounded nonterminal rows and separately inventory provider-prefix objects using a resumable cursor/manifest; never full-scan on every cleanup run.

| Observation | Result |
|---|---|
| PENDING, final object exists and exact hash/type/size match | auto-repair DB to READY after verification; clean stale quarantine later |
| PENDING, final missing, quarantine valid | resume completion |
| PENDING, ready object and quarantine object both exist | verify final, transition, then remove stale quarantine |
| READY, final missing | integrity incident; do not silently recreate unless an authorized source/backup exactly matches |
| READY, bytes/hash/type/size mismatch | integrity incident; never update expected hash |
| DB update failed after delete | mark/tombstone from verified object absence; preserve audit information |
| deleted DB row but object remains | orphan candidate; wait an orphan grace, then delete through a manifest claim |
| temporary provider failure | retryable operational failure, no destructive DB conclusion |

`completeAsset()` evolves to read/check -> copy or `writeOnce` -> verify -> conditional DB transition -> optional old-object cleanup. Object storage adapters must expose atomic write-if-absent or equivalent and trustworthy metadata; never assume a filesystem rename is atomic across DB/storage.

## Integrity Incidents

Auto-repair only placement/state facts proven by expected checksum. Missing PENDING quarantine, a verified completed destination with stale DB state, and stale duplicate quarantine are auto-repairable. READY mismatch, unexpected destination bytes, malformed required snapshot, or a paid source needed by a failed artifact are integrity incidents: preserve evidence, block cleanup/materialization, log safe IDs/reason, alert operations, and require restore/review. Never mutate snapshots or hashes to hide one.

## Deletion Semantics

Use soft deletion/tombstones first: retain ID, immutable hash/type/size, ownership pseudonym, timestamps, and deletion outcome; clear or redact `storageKey` only after operational debugging no longer needs it. This preserves audit/provenance without retaining bytes. Hard-delete tombstones only under a separately approved privacy/retention job. `ProductionArtifact` has no cascading source relationship and is never deleted by this worker.

## Design Retention

Do not aggressively delete purchased/LOCKED designs: their metadata is cheap and supports provenance. Unused anonymous READY designs can receive `retentionExpiresAt` after inactivity, but only after their `DesignAsset` protection is considered. A Design referenced by an unexpired CheckoutIntent or OrderItem remains retained. Once paid snapshot/artifact coverage is established, future policy may tombstone the source Design without affecting paid artifacts; do not implement that initially.

## Anonymous Session Interaction

The signed cookie expires after 30 days (`lib/designs/session.ts`). It limits caller authorization only; it must not directly delete designs, assets, carts, orders, snapshots, or artifacts. Cookie expiry can inform anonymous-design inactivity, but paid records and production copies outlive it. A future authenticated saved design can transfer customer association without changing asset membership or paid provenance.

## Security

All routes/worker calls derive keys from the database and validate ownership/authorization before lookup. Never accept a storage key, path, or owner hash from a cleanup request. Preserve existing opaque IDs, origin checks, server-only storage, and local key allowlist. Cleanup must revalidate after claim to defeat a save/cleanup race. Admin reads of tombstoned sources should return sanitized unavailable; paid admin reads must use order-scoped READY artifacts after cutover. Logs carry safe IDs, state/reason, counts, and timing only—never keys, raw artwork, addresses, cookies, or secrets.

## Observability

Track PENDING age buckets; READY unreferenced count/bytes; eligible count/bytes; claimed/deleted/failed/retried counts; reconciliation repairs; integrity incidents; orphan objects; and candidates blocked by non-READY paid artifacts. Alert on growing old PENDING backlog, repeated delete/reconcile failures, any READY checksum mismatch, nonterminal paid artifacts past SLA, or rapidly growing orphan bytes. Dashboards use aggregates; protected incident drill-down may use IDs.

## Migration Strategy

1. Add `DesignAsset` and its indexes additively; retain `UploadedAsset.designId` and existing behavior.
2. Ship read-only consistency reporting and guarded backfill in dry-run mode.
3. Backfill valid historical designs, verify exact set equality, and enable transactional writes for new designs behind a rollout flag.
4. Run shadow cleanup eligibility/reconciliation reports; cut paid admin downloads to artifacts and establish coverage.
5. Enable dry-run then bounded cleanup. Only after sustained verification deprecate and later remove the old nullable FK in a separate migration.

Do not invent membership for malformed history or drop the old field in the first migration.

## DesignAsset Backfill

Process `Design` IDs in bounded keyset batches, resumably. For each row: parse canonical configuration; extract distinct asset IDs; load assets; check existence, ownership compatibility where known, and hash/READY state appropriate to historical policy; create missing join rows idempotently; then compare the relational set exactly with JSON. Report designs scanned, expected relationships, created rows, missing assets, malformed configurations, hash mismatches, and duplicate layer references. Dry run produces the same counts with no writes. A malformed/missing/mismatched design is reported and left untouched; it does not cause asset deletion.

## Test Plan

1. One asset creates one membership row; repeated layers create one row.
2. One READY source supports multiple immutable designs.
3. Save is atomic with join rows; injected failure leaves neither partial design nor memberships.
4. Dedup returns an existing design only after exact relationship-set verification.
5. Referenced assets cannot be deleted; expired unreferenced PENDING and post-grace READY assets can.
6. Multiple designs, unexpired checkout protection, and anonymous cookie expiry obey their independent retention rules.
7. A non-READY/failed paid artifact blocks cleanup; all READY artifacts permit it when other rules pass; artifact download works after source removal.
8. Completion is idempotent and split PENDING/final/quarantine states repair safely.
9. READY missing/mismatched object becomes an incident, not a rewritten hash.
10. Concurrent save and cleanup cannot lose a newly referenced source; two workers cannot complete the same deletion incorrectly.
11. Dry run deletes nothing; storage outages leave retryable state.
12. Backfill is idempotent/resumable and reports malformed/missing/hash-mismatched history without guessing.
13. Run unit state-machine tests, isolated PostgreSQL transaction/concurrency tests, temporary-root storage contract tests, and E2E customized checkout/admin artifact scenarios.

## Recommended Implementation Sequence

First add the additive `DesignAsset` model plus read-only consistency/backfill reporting, then make `saveDesign()` transactional before enabling dry-run cleanup or any source deletion.

## Phase 1 implementation

Phase 1 adds only the composite-key `DesignAsset` membership table and transactional membership creation for newly saved designs. `UploadedAsset.designId` remains present and unchanged for compatibility. A save validates owner-scoped READY assets, creates the immutable design and distinct membership rows in one serializable transaction, then verifies exact equality between canonical JSON membership and relational membership. Deduplication returns an existing design only when its canonical configuration and relationship set both agree.

Historical verification is read-only and guarded by `ASSET_RECONCILIATION="dry_run"`. Run `pnpm design-assets:verify` to scan in bounded keyset batches and report consistent, missing, extra, malformed, ownership-mismatched, and non-verified references. The backfill framework reports `proposedRelationships`. A separately invoked guarded backfill may run only with `ASSET_RECONCILIATION="repair"` against an explicitly isolated database; it creates only missing `DesignAsset` joins for canonical configurations whose full referenced set is READY and valid. It never invents joins for malformed, missing, ownership-mismatched, or non-READY references, and its second run is idempotent. `ASSET_RECONCILIATION="enabled"` is rejected.

No deletion eligibility service, cleanup worker, storage removal, tombstone, lifecycle mutation, or backfill write is enabled. Cleanup must remain in reporting/dry-run mode until historical coverage and consistency have been reviewed and a later implementation is explicitly approved.

## Phase 2.5 verification note

The isolated webhook concurrency suite has observed one transient PostgreSQL `P2034`/deadlock run that exhausted its existing retry budget; an immediate rerun passed. Record this as a live-payment-readiness follow-up. It does not change asset lifecycle semantics and must be reviewed separately before live payment rollout.

## Phase 2 implementation notes

Phase 2 adds the server-only `evaluateAssetDeletion(assetId, now)` authority. It returns `eligible`, `blocked`, or `incident` with structured reason codes. PENDING assets require expiry plus a configurable safety grace; unused READY assets use `verifiedAt` (falling back to `createdAt`) plus a configurable development/dry-run grace. Any active `DesignAsset`, relevant CheckoutIntent snapshot, missing paid evidence, non-READY production artifact, artifact integrity failure, malformed immutable snapshot, or configured legacy-admin dependency fails closed.

`ASSET_RECONCILIATION` accepts only `disabled`, `dry_run`, or `repair`. Dry run performs inspection and reporting only. Repair permits exactly one non-destructive transition: a conditional PENDING-to-READY database update when the server-derived final object already matches the persisted SHA-256, content type, and byte size. It never changes expected hashes or immutable checkout/order snapshots. Completion now uses the same stable server-derived final key and write-once verification, so duplicate completion converges without overwriting bytes.

Storage inspection classifies quarantine/final combinations, exact READY objects, missing objects, checksum mismatches, and type/size mismatches. READY mismatches, missing READY objects, unverifiable final objects, malformed snapshots, and incomplete paid provenance remain visible incidents; they are never auto-repaired. A stale quarantine duplicate is reported only and is not removed.

Run `pnpm design-assets:reconcile` with explicit dry-run configuration for bounded cursor-based summaries. Reports include PENDING age buckets, READY unreferenced assets, eligible bytes, blocks and incidents by reason, repairable rows, repairs performed, artifact-protected sources, and storage-state counts. They never emit storage keys.

`ASSET_CLEANUP` remains `disabled` (or report-only `dry_run`) and no cleanup execution path exists. Phase 2 adds no row deletion, object deletion, tombstones, cleanup claims, scheduler, or destructive worker.
