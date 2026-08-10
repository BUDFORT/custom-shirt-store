# Asset Cleanup Phase 3 Design

## Objective

Safely remove eligible source-artwork bytes while preserving immutable design, checkout, paid-order, and production-artifact provenance. Cleanup is a bounded server command, never an inline request path or scheduler-specific implementation.

## Current Preconditions

Phase 2.5 supplies authoritative `DesignAsset` membership, fail-closed eligibility, order-owned `ProductionArtifact` source copies, isolated A-N verification, and a removed legacy paid-artwork route. `UploadedAsset` has upload state and storage metadata only; it lacks deletion state, claim ownership, tombstone metadata, durable cleanup audit, and cleanup-run state.

## Destructive Invariants

- Never delete an asset referenced by a committed DesignAsset, active/recoverable checkout, ambiguous payment, or a non-READY/integrity-failed production artifact.
- Revalidate immediately after claim; unknown state is blocked or incident, never eligible.
- A paid READY artifact remains independent and downloadable after source deletion.
- Never rewrite hashes, snapshots, or DesignAsset provenance to make deletion succeed.
- No committed Design may reference bytes being deleted.
- Cleanup only deletes server-derived storage keys and never hard-deletes the initial UploadedAsset row.

## Deletion Lifecycle

Keep upload readiness separate from deletion workflow:

`NONE -> CLAIMED -> DELETING -> DELETED`

`CLAIMED`/`DELETING -> FAILED` for retryable storage or finalization failures. `DELETED` is terminal; integrity incidents are not a deletion state and remain blocked for operator review.

## Proposed Data Model

Additive fields on `UploadedAsset`:

- `deletionState` enum: `NONE`, `CLAIMED`, `DELETING`, `DELETED`, `FAILED`
- `deletionClaimId`, `deletionClaimedAt`, `deletionAttemptCount`
- `deletedAt`, `storageDeletedAt`, `deletionReason`, `deleteFailureCode`

Keep `id`, hash, content type, byte size, owner hash, filename, created/verified timestamps, and DesignAsset joins as tombstone provenance. Clear active storage location only after verified deletion; retain a non-secret key digest if operational correlation is needed. Do not remove `UploadedAsset.designId` in Phase 3.

Add `AssetCleanupRun` (mode, start/end, status, counters, cursor, run ID) and append-only `AssetLifecycleEvent` (asset ID, run ID, event type, reason, attempt, timestamps). Events contain no bytes, addresses, secrets, or raw storage keys.

## Claiming and Concurrency

Use a small keyset candidate query followed by a PostgreSQL transaction with a conditional `updateMany`: state `NONE`, no unexpired claim, expected status/hash/key/version still match. Set a random claim ID and `CLAIMED` timestamp. Re-run `evaluateAssetDeletion()` inside the claim transaction under serializable isolation; release the claim when blocked.

This is compatible with Prisma and prevents two workers from owning an asset. A stale claim can be reclaimed only after a conservative timeout and revalidation.

### Design save race

`saveDesign()` must load candidate assets in its existing transaction with `status=READY` and `deletionState=NONE`. If design save commits first, cleanup revalidation observes DesignAsset and releases. If cleanup claims first, save fails cleanly as unavailable; it never commits a DesignAsset for a claimed/deleted asset.

### Artifact materialization race

Artifact materialization must conditionally claim/use a source only when deletion state is `NONE`. Cleanup rechecks artifact states after claim. Whichever transaction commits first causes the other to revalidate and stop; a non-READY artifact always blocks cleanup.

## Eligibility Revalidation

Dry-run and enabled mode use the same `evaluateAssetDeletion()` authority. The destructive recheck additionally validates claim ownership, deletion state, expected hash/key/type/size, DesignAsset, checkout/payment ambiguity, paid snapshots, artifact coverage/state, grace, legal hold, and storage identity. Any difference releases or marks an incident; it never deletes.

## Storage Deletion Workflow

Recommended order:

1. Transactionally claim and revalidate.
2. Mark `DELETING` for that claim.
3. Remove the payload and all contract sidecars using server-derived key material.
4. `head()` verifies absence.
5. Transactionally finalize tombstone, `storageDeletedAt`, `deletedAt`, reason, and event.

Absent object is idempotent success only when the claimed record still has the expected immutable identity. A delete must remove payload, type, and checksum sidecars as one logical operation; partial sidecar deletion is an incident until verified absent.

## Failure Recovery

| Situation | Handling |
|---|---|
| Storage delete fails/unavailable | `FAILED`, safe bounded retry with backoff |
| Storage succeeds, DB finalization fails | retain claim; retry verifies absence then finalizes |
| DB finalized but object remains | integrity incident; no repeated blind delete |
| Object absent before delete | finalize only after expected identity/claim revalidation |
| Object identity changed | incident; no delete |
| Worker crashes | stale claim recovery after timeout and complete revalidation |
| Non-READY artifact appears | release claim; source remains retained |

## Tombstones and Provenance

DesignAsset rows remain attached to tombstoned assets. Immutable designs retain asset ID/hash provenance but cannot reopen source artwork after retention expiry. Paid orders use ProductionArtifact; unpaid editing APIs return a clear unavailable result and never substitute a paid artifact.

## Design and Checkout Interaction

`SESSION_CREATED`, `PAYMENT_RECEIVED`, recovered payments, review-required payment records, and unexpired checkout intents protect referenced source bytes. Only clearly expired/cancelled intents beyond reconciliation grace cease protection. Any malformed snapshot is an incident.

## ProductionArtifact Interaction

`PENDING`, `COPYING`, `RETRYABLE_FAILURE`, and `INTEGRITY_FAILURE` block cleanup. READY source copies permit eligibility only when all other protections and grace checks pass. Cleanup never deletes artifacts, order snapshots, or paid-order evidence.

## Integrity Incidents

Integrity incidents block automatic deletion. Operators must explicitly resolve or waive them through a future audited workflow; cleanup must never erase corrupted evidence as a shortcut.

## Feature Flags

`ASSET_CLEANUP=disabled|dry_run|enabled` remains strict. `enabled` additionally requires `ASSET_CLEANUP_CONFIRMATION_TOKEN` to match a deployment-only expected value and production-safe storage configuration. Invalid mode or missing confirmation fails closed at startup. No fallback from enabled to dry-run.

## Batch Limits

Defaults: 25 assets, 100 MB maximum bytes, 60-second time budget, keyset cursor, exponential retry/backoff, and stop on systemic storage outage while continuing independent safe candidates after isolated incidents. Report candidate/claimed/deleted/blocked/incident/failed counts.

## Audit Trail

Persist one cleanup run plus append-only lifecycle events for claim, release, deletion attempt, verified deletion, failure, and incident. Structured logs mirror IDs/reason codes/counts only. Do not emit storage keys or artwork metadata beyond safe type/byte/hash fragments.

## Cleanup Run Model

`AssetCleanupRun` is warranted: it gives operators bounded run history, dry-run/enabled comparison, resumable cursors, and durable counters without a dashboard. A CLI/server command is sufficient initially:

`runAssetCleanup({ mode, batchSize, maxBytes, cursor, now })`

## Observability

Expose CLI JSON summaries and structured events for dry-run divergence, claim age, failures, incidents, protected paid dependencies, and byte estimates. Build UI only after operational use proves it necessary.

## Backup and Restore Preconditions

Before production enablement: verified database backup and restore, versioned/private object storage or tested backup, paid artifact coverage audit, repeated dry-run stability, alerting, approved retention policy, production storage adapter, and documented incident runbook. Deletion is not described as reversible without a tested restore.

## Migration Strategy

Phase 3A: additive deletion fields, run/event models, indexes; implementation remains disabled/dry-run.

Phase 3B: claiming/revalidation and dry-run parity with destructive fixture matrix.

Phase 3C: guarded enabled storage deletion behind confirmation gate. Do not remove source fields, DesignAsset, or `UploadedAsset.designId` in these phases.

## Test Plan

Cover real PostgreSQL concurrency and temporary local storage: single claim, design-save race, materialization race, active references, storage failure/recovery, absence verification, identity mismatch, stale claim recovery, idempotent reruns, limits, dry-run zero writes, audit events, tombstone provenance, paid artifact download after source deletion, malformed snapshots, and payload-plus-sidecar removal. No deletion test may use development storage.

## Destructive Fixture Matrix

Use an isolated matrix with `eligible`, `claimed`, `deleted`, `blocked`, `failed`, `recovered`, and `incident` rows. It must prove exactly one owner, no live-reference deletion, failure recovery after storage/DB split outcomes, and zero key leakage before any enabled rollout.

## Production Enablement Gates

All tests/matrix green; DesignAsset consistency clean; paid artifact coverage clean; legacy route absent; stable repeated dry runs; confirmed backups/restores; production storage support; alerting; retention approval; operator runbook; explicit deployment confirmation token.

## Recommended Implementation Sequence

Implement Phase 3A only first: additive schema, server-only claim/revalidation DTOs, durable run/event audit, dry-run command, and isolated tests. Keep `ASSET_CLEANUP=enabled` unavailable until Phase 3B/3C reviews.

## Phase 3A implementation notes

Phase 3A is a non-destructive, additive implementation. `UploadedAsset` has temporary claim metadata, while `AssetCleanupRun` and `AssetLifecycleEvent` record dry-run activity. No existing asset, design, artifact, paid snapshot, checksum, content type, byte size, or storage key is deleted or rewritten.

Claims use a generated opaque token and a run-bound `CLAIM_ACQUIRED` audit event. A release must match both the claim token and acquiring run. A live claim cannot be stolen; a claim older than `ASSET_CLEANUP_CLAIM_TIMEOUT_MINUTES` is reclaimed with a new token and a `CLAIM_RECLAIMED` event. Repeating a valid release is harmless.

Each claimed candidate is evaluated immediately before and immediately after the claim. If a concurrent design save adds a `DesignAsset`, the second evaluation reports `BLOCKED_BY_DESIGN` and releases the claim. If a non-READY `ProductionArtifact` appears, it reports `BLOCKED_BY_NONREADY_PRODUCTION_ARTIFACT` and releases the claim. Two workers use conditional updates, so exactly one worker owns a candidate at a time; neither worker touches storage.

The isolated PostgreSQL Phase 3A verification covers claim ownership, stale reclaim, five concurrent-worker races, design-save and artifact races, and the A-N lifecycle matrix. CLI output contains only run IDs, counters, reason counts, byte estimates, and cursors; it does not print storage keys, filesystem paths, artwork, customer data, cookies, secrets, or connection strings. `ASSET_CLEANUP=disabled` performs no work. `ASSET_CLEANUP=enabled` and invalid values fail closed.

Allowed writes are limited to `AssetCleanupRun`, `AssetLifecycleEvent`, and temporary claim acquisition/release fields. Destructive cleanup, `DELETED` transitions, storage deletion, storage-key clearing, and cleanup workers are explicitly absent. Phase 3B remains blocked on a separately approved destructive design, durable deletion semantics, production storage operational controls, backup/restore rehearsal, and a reviewed retention policy.
