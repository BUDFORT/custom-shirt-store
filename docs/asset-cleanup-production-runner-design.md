# Asset Cleanup Production Runner Design

## Runner-A implementation status

Runner-A adds a server-only pre-flight evaluator, a durable singleton execution lease, and a test-only bridge to the existing isolated destructive state machine. It has no HTTP route, browser import, scheduler, or production CLI. The bridge requires `NODE_ENV=test`, `RUN_DATABASE_TESTS=1`, an isolated test database bound as `DATABASE_URL`, an explicit Runner-A opt-in, and an S3 prefix containing `test`.

The lease is additive database state keyed by `production`; it uses an opaque hashed token, holder run ID, and expiry. Per-asset claims, eligibility checks, coverage, verified deletion, tombstones, retries, and integrity handling remain the existing authoritative implementation.

## Runner-A verification record

The test-only Runner-A bridge was exercised against a newly provisioned isolated PostgreSQL database with all 14 migrations applied and a generated, isolated Cloudflare R2 test sub-prefix. It deleted exactly one synthetic READY unused source object after normal eligibility evaluation, verified its absence, finalized one tombstone while retaining checksum/content-type/byte-size provenance, recorded the expected lifecycle events, left ProductionArtifacts unchanged, and released the durable lease.

Runner-A hardening coverage now verifies: concurrent singleton-lease acquisition and stale recovery; pre-claim and pre-delete pause barriers; stop-on-integrity and stop-on-storage-unavailability behavior; byte and deterministic time caps; fresh revalidation before deletion; retry-safe database-finalization recovery; and the existing Phase 3B protection matrix. The pause barriers and injected clock exist only in the server-only destructive test harness; there is no runtime hook, HTTP route, scheduler, normal package script, CLI, arbitrary asset input, or browser import for Runner-A.

The R2 test always creates a unique sub-prefix beneath a configured prefix containing `test`, writes synthetic bytes only, and removes the generated object in a `finally` block. It never reads or operates on development or production artwork.

## Production gates and future Runner-B

The pre-flight evaluator returns `READY` only when custom designs, private S3 storage, production mode, cleanup enablement, exact confirmation, retention approval, fresh backup evidence, three-run stability, DesignAsset consistency, paid coverage, quiet alerts, and explicit invocation all pass. Runner-A cannot use that result to execute production cleanup.

Runner-B requires separate approval for a manual server-side CLI, operational ownership, and a separately approved canary. Production destructive cleanup remains disabled.
