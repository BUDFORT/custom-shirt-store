# Asset Cleanup Production Runner Design

## Runner-A implementation status

Runner-A adds a server-only pre-flight evaluator, a durable singleton execution lease, and a test-only bridge to the existing isolated destructive state machine. It has no HTTP route, browser import, scheduler, or production CLI. The bridge requires `NODE_ENV=test`, `RUN_DATABASE_TESTS=1`, an isolated test database bound as `DATABASE_URL`, an explicit Runner-A opt-in, and an S3 prefix containing `test`.

The lease is additive database state keyed by `production`; it uses an opaque hashed token, holder run ID, and expiry. Per-asset claims, eligibility checks, coverage, verified deletion, tombstones, retries, and integrity handling remain the existing authoritative implementation.

## Production gates and future Runner-B

The pre-flight evaluator returns `READY` only when custom designs, private S3 storage, production mode, cleanup enablement, exact confirmation, retention approval, fresh backup evidence, three-run stability, DesignAsset consistency, paid coverage, quiet alerts, and explicit invocation all pass. Runner-A cannot use that result to execute production cleanup.

Runner-B requires separate approval for a manual server-side CLI, operational ownership, and a separately approved canary. Production destructive cleanup remains disabled.
