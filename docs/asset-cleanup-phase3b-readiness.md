# Asset Cleanup Phase 3B Readiness

## Current Verified State

Phase 3A is committed as `4793d97 feat: add dry-run asset cleanup claims`. It provides PostgreSQL-backed dry-run claims, stale-claim recovery, revalidation, run/event records, and a disabled-by-default CLI. Its isolated claim, race, and A-N tests passed. `ASSET_CLEANUP=enabled` is explicitly rejected.

At audit time, the active replacement development database's read-only DesignAsset verification scanned zero designs and reported zero inconsistent or proposed memberships. The Phase 3A report scanned zero UploadedAsset rows. This verifies that this database has no historical asset/design data to reconcile; it is not evidence of production artifact coverage in a populated environment.

## Proposed Phase 3B Boundary

Phase 3B should implement, but leave disabled by default, a server-only destructive state machine for isolated test and development fixtures:

1. claim and revalidate an eligible source using its immutable key, SHA-256, type, and byte size;
2. atomically move its claim to `DELETING`;
3. verify the stored object identity, remove the complete storage object contract, and verify complete absence;
4. persist a terminal tombstone or retryable failure with append-only events; and
5. prove recovery and concurrency behavior with an isolated PostgreSQL plus temporary-storage matrix.

It must not delete database rows, DesignAsset provenance, order snapshots, or ProductionArtifacts. It must not clear `storageKey` or rewrite immutable source metadata.

## Proposed Phase 3C Boundary

Phase 3C is production enablement only: a private production object-store implementation, backup/restore exercises, production-like dry-run history, monitoring and alerts, an operator runbook, approved retention policy, and an explicit deployment-only confirmation process. These are not prerequisites for writing disabled, isolated Phase 3B code.

## Phase 3C-A implementation status

Phase 3C-A adds a server-only private S3-compatible adapter, suitable for Cloudflare R2 through its HTTPS endpoint, and a protected ProductionArtifact integrity-manifest service. The adapter maps its one-object representation to `PRESENT`, `ABSENT`, and `UNAVAILABLE`; `PARTIAL` has no ordinary atomic-object representation. It verifies SHA-256 metadata against actual bytes and preserves create-if-absent, idempotent-retry, identity-mismatch, and verified-delete semantics.

Its adapter-level restore test uses isolated in-memory S3-compatible prefixes to copy, remove, restore, and checksum-verify both READY source artwork and paid ProductionArtifact data. This is not a deployed-provider or production-backup claim. See [production storage and restore](./production-storage-and-restore.md) for configuration, provider security, retention, backup, migration, and restore requirements. `ASSET_CLEANUP=enabled` remains rejected and production destructive cleanup remains impossible.

## Current Blockers

| Classification | Blocker | Why it blocks Phase 3B implementation |
|---|---|---|
| C. Missing storage contract capability | `head()` returns `null` when either the payload or `.type` sidecar is absent. | It cannot distinguish complete deletion from partial sidecar loss. |
| C. Missing storage contract capability | `remove()` is best-effort parallel `rm(..., { force: true })`. | It is idempotent for an already-absent local file, but does not return a deletion receipt or classify partial removal. |
| A. Missing design decision | No authoritative definition of complete absence for payload, `.type`, and `.sha256` sidecars. | Finalizing a tombstone after a partial deletion would destroy evidence. |
| B. Missing schema/data model | No retry schedule/failure timestamp and no destructive run mode/counters/event types. | `FAILED` exists but bounded recovery, operator reporting, and destructive audit provenance cannot be expressed durably. |
| A. Missing design decision | The cleanup policy does not state whether a `FAILED` deletion may be retried automatically, how long to back off, or which errors are terminal incidents. | Retry behavior must fail closed and be deterministic before code is written. |
| B. Missing schema/data model / A. Missing design decision | Current artifact query only checks whether *some* artifact with `sourceAssetId` exists and whether all found artifacts are READY. | It does not prove every paid OrderItem snapshot referencing an asset has its required READY `SOURCE_COPY` artifact, nor restrict the query to that kind. |
| D. Missing test infrastructure | No destructive temporary-storage adapter/fault injection exists. | Phase 3B needs deterministic partial sidecar, remove, finalize, crash, and identity-change tests. |
| G. Already solved | Temporary claim ownership, stale reclaim, pre/post claim eligibility, race coverage, DesignAsset provenance, legacy paid admin route removal, and order-scoped paid artifact downloads. | These can be reused; do not redesign them. |
| F. Production-only prerequisite | R2/S3, backup/restore, alerting, retention approval, and runbook. | Required before production enablement, not before disabled test-only implementation. |

## Storage Contract Assessment

`DesignAssetStorage` currently has `read`, `head`, `writeOnce`, `move`, and `remove`. Local storage uses three files: payload, `.type`, and optional `.sha256`.

- `remove()` is idempotent for already-absent paths because it uses forced removal. It attempts payload and sidecar removal together, but a partial failure can leave an unobservable partial state.
- `head()` can confirm a fully readable present object, but cannot reliably confirm complete absence: a missing `.type` causes `null` even when payload or checksum data remains.
- `inspectAssetStorage()` can verify expected identity before deletion when all files are readable, including by hashing bytes when `.sha256` is unavailable. The destructive path must perform this check after it owns the `DELETING` claim, immediately before remove.
- Local storage cannot currently distinguish payload-only, type-only, checksum-only, or combinations after removal. It therefore cannot safely finalize a tombstone after a failed/partial remove.

Minimum Phase 3B contract change: add a server-only inspection operation returning a discriminated complete state, for example `absent`, `present` (with verified metadata), or `partial` (with safe component-presence flags only). Add a removal operation that accepts the expected immutable identity and returns only after an immediate complete-absence inspection; partial state must be a typed integrity incident. Keep keys server-derived and never return them to callers.

For R2/S3, prefer a single immutable object with authoritative object metadata/version information rather than filesystem sidecars. The production adapter must still implement the same `present | absent | partial/inconsistent` semantics, verify identity before deletion, and verify absence/version after deletion. It must not rely on eventual consistency without documented handling.

## Tombstone/Deletion State Assessment

The Phase 3A `UploadedAsset` fields are sufficient for claim identity (`cleanupClaimId`), ownership timing (`cleanupClaimedAt`), attempt count, state (`NONE`, `CLAIMED`, `DELETING`, `DELETED`, `FAILED`), failure code, and terminal timestamps (`deletedAt`, `deletionVerifiedAt`). They deliberately retain source identity and `storageKey`, which is correct.

An additive Phase 3B migration is still required for bounded recovery and auditability:

- add `cleanupFailedAt` and `cleanupNextRetryAt` on `UploadedAsset`;
- add `ENABLED` to `AssetCleanupRunMode` and deleted/failed counters to `AssetCleanupRun`;
- add `DELETE_STARTED`, `DELETE_VERIFIED`, `DELETE_FAILED`, and `DELETE_RECOVERED` to `AssetLifecycleEventType`.

The event reason should remain a reason code only; never persist raw storage paths or bytes. Existing claim-token/run linkage can remain event-based, provided every destructive transition also requires the current token.

## Destructive Workflow

1. Select a bounded keyset batch and create an `ENABLED` run only after feature-gate validation.
2. Claim with a conditional update, then evaluate policy and storage identity. Any blocked/incident result releases the claim and records an event.
3. In a short transaction, transition only the current token from `CLAIMED` to `DELETING`; record `DELETE_STARTED`.
4. Outside the transaction, inspect the object against persisted key/SHA-256/type/size, remove the full contract, then inspect again.
5. In a second conditional transaction, finalize only the same `DELETING` token as `DELETED`, retain immutable metadata and `storageKey`, set both verification/tombstone timestamps, and record `DELETE_VERIFIED`.
6. On an unavailable storage operation, retain enough state to retry with bounded backoff. On identity mismatch or partial sidecars, record an incident/failure and do not blind-retry removal.

## Recovery Semantics

| Situation | Required Phase 3B result |
|---|---|
| Storage removal succeeds, DB finalization fails | Leave/recover the `DELETING` claim; a retry verifies complete absence and finalizes without another blind delete. |
| `DELETING` set, storage removal fails | `FAILED`, failure code/time/next retry; source identity remains unchanged. |
| Object already absent | Finalize only after current-token and immutable-identity checks establish this is a recovery of the same deletion attempt; otherwise incident. |
| Object identity changes after claim | Incident; release/fail claim without removal. |
| Storage unavailable | Retryable failure with bounded backoff; no tombstone. |
| Crash before remove | Stale `DELETING` recovery revalidates identity and eligibility before any action. |
| Crash after remove | Stale recovery confirms complete absence then finalizes. |
| Partial local sidecar deletion | Integrity failure; never finalize as deleted; preserve remaining evidence and require operator remediation. |
| Retry with stale claim | New claim token only after timeout; stale token cannot transition or finalize. |

## Destructive Fixture Matrix

Use one new isolated PostgreSQL plus temporary-storage suite. It must cover:

1. eligible READY source: complete deletion and tombstone;
2. DesignAsset-protected source: no removal;
3. active-checkout-protected source: no removal;
4. non-READY paid artifact source: no removal;
5. integrity incident: no removal;
6. identity changes after claim: no removal;
7. remove failure: retryable failure/backoff;
8. removal succeeds but final DB transition fails: later safe finalization;
9. expected absence recovery and unexpected absence incident;
10. stale destructive claim recovery;
11. two destructive workers converge to one owner;
12. concurrent design save blocks/release before removal;
13. concurrent non-READY ProductionArtifact blocks/release before removal;
14. payload/type/checksum partial sidecar failures;
15. rerun idempotency after `DELETED` and after `FAILED`;
16. READY ProductionArtifact remains downloadable after source deletion;
17. DesignAsset provenance remains after tombstone;
18. paid snapshots are byte-for-byte unchanged;
19. dry-run and enabled eligibility sets agree before destructive transitions; and
20. batch item, byte, and time limits stop safely and preserve cursors.

Every row must assert storage identity before/after and no database-row deletion.

## ProductionArtifact Coverage

The current `ProductionArtifact` data model has the needed immutable relation: `sourceAssetId`, `orderItemId`, `kind`, `status`, checksum, and order-item design snapshot. The current eligibility query is not sufficient proof of complete paid coverage because it queries only by `sourceAssetId` and status. It must be strengthened in Phase 3B to derive every paid OrderItem snapshot reference, require a corresponding `SOURCE_COPY` for that exact OrderItem/source/checksum, and require all such artifacts to be `READY`. Missing expected artifact records remain incidents. This is a Phase 3B code/design blocker only if cleanup policy can ever make a paid-reference source eligible; the present permanent `DesignAsset` block conservatively prevents that today.

## Historical Dependency Review

The legacy `/api/admin/design-assets/[assetId]` paid-order route is absent. Admin paid artwork uses the authenticated order-scoped ProductionArtifact route, and the component labels it "Order-owned source artwork." DesignAsset backfill has guarded coverage. The replacement development database is empty of DesignAsset and UploadedAsset records at audit time.

Remaining source-byte dependencies are intentional: authoring, materialization of pending artifacts, and any design/session workflow still require UploadedAsset bytes. Eligibility blocks committed DesignAsset, active checkout snapshots, non-READY artifacts, integrity failures, and ambiguous malformed snapshots. The Phase 3B recheck must retain those blocks through the `DELETING` transition.

## Feature Flag / Confirmation Gate

Keep `ASSET_CLEANUP=disabled | dry_run | enabled` strict. In Phase 3B:

- `disabled`: no run and no writes;
- `dry_run`: existing non-destructive claim/report behavior only;
- `enabled`: accepted only by server-only configuration when all destructive guards pass.

Require a second exact server-only value such as `ASSET_CLEANUP_DESTRUCTIVE_CONFIRM` matching a deployment-provided confirmation token. Test may enable destructive mode only with an explicit test-only value and a temporary storage root. Development must require both `NODE_ENV !== production` plus an explicit local-test authorization. Production must reject local storage and require a production adapter plus a distinct confirmation value. No invalid or incomplete configuration may fall back to dry-run.

## Implementation Prerequisites

1. Approve complete-absence and partial-sidecar semantics.
2. Extend the storage contract and implement deterministic temporary/local fault injection.
3. Approve retry classifications/backoff and the missing-paid-artifact coverage rule.
4. Add the narrow Phase 3B migration for recovery fields/run/event reporting.
5. Implement only the disabled server-only state machine and fixture matrix.

## Production Enablement Prerequisites

- private production storage adapter with tested identity/delete/absence semantics;
- backup and checksum-verified restore exercise;
- evidence of stable production-like dry runs and complete paid artifact coverage;
- monitoring, alerts, incident and recovery runbook;
- approved retention/legal/privacy policy and explicit deployment confirmation.

## Recommended Next Steps

Approve the storage complete-absence contract, retry policy, and exact paid-artifact coverage query before designing the narrow Phase 3B migration and isolated destructive test plan.

## Verified Storage Absence Contract

Replace the deletion-path use of ambiguous `head()` with a server-only `inspectDeletionTarget(key)` contract. It returns one of these discriminated states:

| State | Meaning | Safe metadata |
|---|---|---|
| `PRESENT` | Every required component exists and the payload is readable. | content type, byte size, SHA-256 if stored/derived, and component names (`payload`, `type`, `sha256`) only. |
| `ABSENT` | Every required component is absent. | no identity metadata. |
| `PARTIAL` | At least one but not all required components is present, or a component cannot be interpreted consistently. | boolean component-presence map and a safe reason code only. |
| `UNAVAILABLE` | Provider/permission/timeout error prevents a definitive inspection. | safe provider failure code only. |

`PARTIAL` is never ordinary not-found. It is an integrity condition and blocks finalization. The contract is server-only; keys and storage paths remain internal to the adapter and are never returned from route handlers, CLI summaries, or events.

For a READY `UploadedAsset` stored by the current `writeOnce` path, complete presence is exactly payload + `.type` + `.sha256`; complete absence requires all three absent. `writeOnce` is also used for ProductionArtifact objects. The optional SHA fallback in current `head()` is suitable for non-destructive reads but not for deletion proof. The existing `move()` does not move `.sha256`; Phase 3B must not use it as evidence of a complete source representation.

## Delete Receipt Semantics

Prefer one narrow adapter operation over exposing raw `remove()` orchestration:

`deleteVerified(key, expected: { sha256, contentType, byteSize, components }) => DeleteReceipt`

The adapter must inspect, compare the current object to expected immutable identity, remove all required components, then inspect again before returning. The result is one of:

- `REMOVED`: identity matched and complete absence is verified;
- `ALREADY_ABSENT`: complete absence was found before deletion;
- `IDENTITY_MISMATCH`: present data did not match expected SHA-256/type/size;
- `PARTIAL`: pre- or post-operation storage representation is incomplete;
- `UNAVAILABLE`: no definitive result due to a transient provider failure.

The domain service decides whether `ALREADY_ABSENT` is idempotent success: only a matching `DELETING` claim and immutable database identity can make it safe to finalize. The adapter must never delete after an identity mismatch and must never downgrade `PARTIAL` to absent.

For R2/S3, the same contract maps to one object plus immutable metadata/version fields. `PRESENT` means object bytes and metadata match; `ABSENT` means the object/version is definitively absent; `PARTIAL` represents metadata/version inconsistency or a multi-object implementation disagreement. Eventual-consistency behavior must be surfaced as `UNAVAILABLE`, not guessed as absence.

## Failure Taxonomy

Use reason codes, not exception strings:

| Class | Codes | Result |
|---|---|---|
| Retryable | `STORAGE_UNAVAILABLE`, `STORAGE_TIMEOUT`, `FILESYSTEM_TRANSIENT`, `DATABASE_SERIALIZATION_CONFLICT`, `FINALIZE_DATABASE_UNAVAILABLE`, `POST_DELETE_VERIFICATION_UNAVAILABLE` | bounded retry or stale-claim recovery; no tombstone yet. |
| Integrity/terminal | `SOURCE_IDENTITY_MISMATCH`, `SOURCE_CHECKSUM_MISMATCH`, `SOURCE_TYPE_SIZE_MISMATCH`, `STORAGE_PARTIAL_COMPONENTS`, `STORAGE_UNEXPECTED_COMPONENT`, `PAID_SNAPSHOT_MALFORMED`, `PAID_ARTIFACT_COVERAGE_MISSING`, `PAID_ARTIFACT_COVERAGE_AMBIGUOUS` | stop automatic deletion and require operator review. |
| Idempotent completion | `ALREADY_ABSENT_AFTER_OWNED_DELETE` | finalize only from the same/recovered `DELETING` operation after all provenance checks. |

## Retry and Backoff Policy

Increment `cleanupAttempts` when a claim transitions to `DELETING`, not merely when it is examined. Add configured `ASSET_CLEANUP_MAX_ATTEMPTS` (default 5, bounded 1–10), `ASSET_CLEANUP_RETRY_BASE_SECONDS` (default 300, bounded), and `ASSET_CLEANUP_RETRY_MAX_SECONDS` (default 86,400, bounded). Retry delay is capped exponential backoff with cryptographically generated jitter from 0–20%.

On a retryable pre-delete failure, record first/last failure times and `nextRetryAt`, transition to `FAILED`, and clear active claim ownership. A later worker acquires a fresh token only after `nextRetryAt`. On a timeout/crash where deletion may already have happened, retain `DELETING`; stale recovery must inspect before deciding whether to remove, retry, or finalize. At the configured maximum, set no next retry and emit a terminal operator-review event. Integrity failures never schedule automatic deletion retries.

## Crash Recovery

| Crash point | Restart behavior |
|---|---|
| Before storage delete | stale `DELETING` claim revalidates policy and `PRESENT` identity; safe to resume only with a new/recovered token. |
| During delete | inspect. `PARTIAL` is integrity/operator review; `UNAVAILABLE` remains uncertain `DELETING`; `PRESENT` may retry under policy. |
| Payload deleted before sidecars | `PARTIAL`; no automatic blind cleanup or tombstone. |
| Complete absence before DB finalize | stale recovery sees `ABSENT`, verifies original `DELETING` provenance/identity, and finalizes idempotently. |
| DB finalization before event/run counters | tombstone is authoritative; a reconciliation pass writes missing terminal reporting idempotently without storage access. |

## Phase 3B Schema Delta

Additive migration only; retain all Phase 3A fields and source identity:

- `UploadedAsset.cleanupFirstFailedAt DateTime?`
- `UploadedAsset.cleanupLastFailedAt DateTime?`
- `UploadedAsset.cleanupNextRetryAt DateTime?` with an index beginning `cleanupState, cleanupNextRetryAt`
- `UploadedAsset.cleanupDeletionStartedAt DateTime?`
- `AssetCleanupRunMode.ENABLED`
- `AssetCleanupRun.deleted Int @default(0)` and `AssetCleanupRun.failed Int @default(0)`
- `AssetLifecycleEventType.DELETE_STARTED`, `DELETE_VERIFIED`, `DELETE_FAILED`, `DELETE_RECOVERED`, and `OPERATOR_REVIEW_REQUIRED`

Existing `cleanupAttempts`, `cleanupFailureCode`, `deletedAt`, and `deletionVerifiedAt` remain the attempt count, safe reason, tombstone timestamp, and complete-absence timestamp. No source checksum, content type, byte size, DesignAsset, snapshot, ProductionArtifact, or `storageKey` mutation is required.

## Paid Artifact Coverage Predicate

An UploadedAsset source is covered for paid-order retention only when every paid OrderItem design snapshot that references the exact `(sourceAssetId, sha256)` has one matching `ProductionArtifact` that:

1. belongs to that same `orderItemId`;
2. has `kind = SOURCE_COPY`;
3. has `status = READY`;
4. has the expected snapshot SHA-256 and artifact SHA-256;
5. has `sourceAssetId` equal to the referenced source ID; and
6. has provenance (`sourceDesignId`, version, snapshot hash) compatible with the immutable order snapshot.

One asset repeated within an OrderItem needs one matching logical source copy. The same asset used by two OrderItems, including across orders, needs a matching READY source copy for each item. Multiple assets require independent coverage. A READY artifact with mismatched checksum is an integrity incident; a missing artifact, wrong item, absent sourceAssetId, malformed snapshot, or ambiguous provenance blocks cleanup. Treat `sourceAssetId = null` as not covered even if a checksum matches; checksum-only historical matching is unsafe without an approved audited migration.

Refunded or cancelled payment outcomes do not relax this rule in Phase 3B. Durable paid/refunded order artifacts remain retained until a separately approved order-retention policy says otherwise. Cancelled checkout intents remain governed by checkout-intent eligibility, not this predicate.

## Coverage Query

Correctness requires parsing immutable `OrderItem.designSnapshot` per paid item and comparing each unique asset reference to that item's artifacts. Querying `ProductionArtifact` only by `sourceAssetId` cannot discover a missing artifact claim.

For Phase 3B scale, add an immutable `OrderItemAssetReference` relation populated transactionally from the validated order snapshot: `orderItemId`, `sourceAssetId`, `sha256`, `sourceDesignId`, `sourceDesignVersion`, and `designSnapshotHash`, unique on `(orderItemId, sourceAssetId, sha256)` and indexed by `(sourceAssetId, sha256)`. The coverage service then fetches references by source identity with each OrderItem's matching `SOURCE_COPY` artifacts and treats any unmatched reference as blocked/incident. Historical rows require a guarded, non-destructive backfill that parses snapshots; malformed rows remain incidents. Without this relation, an all-paid-OrderItem snapshot scan is correct but operationally unacceptable as the authoritative per-asset cleanup query.

## Coverage Test Matrix

Cover: one matching READY item; PENDING; INTEGRITY_FAILURE; checksum mismatch; wrong OrderItem; duplicate same-item layer; two items in one order; two orders; malformed snapshot; no artifact; null `sourceAssetId` despite matching checksum; and refunded/cancelled policy. Every case must assert whether result is `covered`, `blocked`, or `incident`, never an inferred eligible result.

## Destructive Fault Injection

Provide a test-only `FaultInjectingDesignAssetStorage` that wraps temporary local storage and accepts a per-key scripted sequence. Controls must deterministically produce: success; failure before mutation; payload-then-sidecar failure; sidecar-then-payload failure; post-delete inspection unavailable; identity mutation after claim; complete prior absence; and transient failure followed by success. It exposes only the new inspection/delete-receipt contract and safe component-state assertions. It must never target a development root, and tests must create unique temporary roots.

## Phase 3B Implementation Decision

Safe to implement Phase 3B test-only/disabled-by-default: **NO**.

Remaining engineering blockers are contract approval for complete absence, receipt/idempotency semantics, failure classification/backoff, the additive schema/relation delta, and deterministic fault-injection tests. Production R2/S3, backup/restore, monitoring, runbooks, retention approval, stable production dry runs, and production confirmation remain production-only blockers.

## Implemented Prerequisites

The approved prerequisite contracts are now implemented while `ASSET_CLEANUP=enabled` remains rejected: the server-only storage interface exposes typed inspection and verified-delete receipts; local storage represents READY objects as payload, `.type`, and `.sha256`; retry classification/backoff is pure; and new paid OrderItems transactionally persist normalized references with immutable SOURCE_COPY claims. Historical reference backfill is bounded, dry-run by default, and permits writes only with the existing isolated-test authorization. This is not a cleanup worker and does not authorize deletion outside temporary test storage.

## Verification Record

- Fresh migration replay applied all twelve migrations chronologically, reported clean status and zero schema drift, and verified the Phase 3B tables, enum values, fields, and indexes.
- A freshly migrated and seeded isolated PostgreSQL database passed the complete guarded suite. The verification includes payment reconciliation, webhook concurrency, ProductionArtifact, DesignAsset lifecycle/backfill, A-N lifecycle matrix, Phase 3A claims, normalized `OrderItemAssetReference` persistence, historical paid-reference backfill, and paid-artifact coverage.
- The normalized historical reference backfill is dry-run first, reports malformed snapshots rather than guessing, collapses duplicate source layers per OrderItem, converges on a second repair run, and is restricted to an explicitly authorized isolated test database.
- Paid-artifact coverage requires the exact OrderItem, source asset ID, checksum, provenance/logical identity, and a READY `SOURCE_COPY`. Missing, pending, wrong-item, malformed, or integrity-failed states do not report coverage.
- Deterministic temporary-storage fault injection covers complete removal, prior absence, partial payload/sidecar representations, identity mismatch, transient retry, and unavailable post-delete inspection. It is test-only and uses unique temporary roots.
- The local adapter implements a typed receipt and can verify object identity before removal and complete absence afterward. No route, API, CLI worker, or client bundle invokes `deleteVerified`.
- Browser bundle audit found no Prisma, database URLs, PostgreSQL adapters, storage keys, destructive adapter implementation, test controls, retry internals, or paid-reference server services in client output.
- `ASSET_CLEANUP=enabled` is still explicitly rejected. There is no development destructive switch, no deletion worker, and no public input path for a storage key.

## Remaining Blockers Before Any Destructive Worker

1. Implement and independently review the server-only deletion state machine, including owned `DELETING` transitions, tombstone finalization, and stale-claim recovery.
2. Add the approved disabled-by-default worker/CLI gating, limits, operator confirmation, and durable deletion events/counters.
3. Complete the full destructive fixture matrix only against isolated PostgreSQL plus temporary storage.
4. Before production enablement, provide a production private-object-storage adapter, backup/restore evidence, monitoring and runbooks, approved retention policy, and an explicit production confirmation process.

## Test-Only Destructive State Machine

Phase 3B now has a server-only `runAssetCleanupDestructiveTest` harness. It is not imported by application routes, normal commands, or the dry-run cleanup CLI. It refuses to run unless all of the following hold: `NODE_ENV=test`, `RUN_DATABASE_TESTS=1`, an isolated `TEST_DATABASE_URL`, `ASSET_CLEANUP_TEST_DESTRUCTIVE=enabled`, and a storage root below the operating-system temporary directory.

The workflow first uses the same eligibility predicate as dry-run, acquires an owned claim, revalidates eligibility, transitions to `DELETING`, verifies a complete representation and exact immutable identity, invokes `deleteVerified`, and finalizes a tombstone only after complete absence. The `UploadedAsset` row, provenance, storage key, DesignAsset rows, snapshots, and ProductionArtifacts remain intact. `ASSET_CLEANUP=enabled` is still rejected by normal configuration and the normal cleanup CLI.

Retryable storage or finalization failures retain a typed failure code and schedule bounded retry. Partial representations and identity mismatches become terminal operator-review failures. A stale `DELETING` row is reclaimed only through a new claim and a full eligibility recheck; it does not implicitly authorize another deletion. Complete absence is accepted only when a prior owned destructive attempt establishes recovery provenance.

The isolated PostgreSQL plus temporary-storage matrix covers successful tombstones, dependency blocks, identity and representation failures, transient failures, post-delete finalization recovery, unexpected absence, stale ownership, concurrent workers, and batch/byte limits. This is safety evidence for future work only. Development and production destructive cleanup remain impossible.

### Test-Only Verification Results

- The dedicated destructive matrix passes against a fresh isolated PostgreSQL database and unique operating-system temporary storage root. It verifies tombstone idempotency, typed failure/retry state, stale `DELETING` recovery, two-worker convergence, dependency races, and bounded batch/byte behavior.
- The complete guarded suite passes with **229 passed, 0 failed, 1 skipped**. The normal suite remains non-destructive and retains its guarded-test skips.
- Fresh migration replay applies all thirteen migrations, validates the schema, reports zero drift, and verifies the Phase 3B run-counter columns.
- The active replacement development database received only the harmless additive run-counter migration. No cleanup workflow, `deleteVerified` call, storage deletion, row deletion, or source mutation was run there.
