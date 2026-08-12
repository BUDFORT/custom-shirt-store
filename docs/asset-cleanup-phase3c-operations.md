# Asset Cleanup Phase 3C-B operations

## Safety boundary

Cleanup remains disabled by default. This release adds observation, alert evaluation, retention settings, a confirmation gate, dry-run history, and an advisory checklist. It does **not** add a production destructive runner, scheduler, customer control, or ProductionArtifact deletion path.

`ASSET_CLEANUP=enabled` is rejected unless `NODE_ENV=production` and `ASSET_CLEANUP_PRODUCTION_CONFIRMATION` exactly equals `I_UNDERSTAND_THIS_DELETES_SOURCE_ARTWORK`. Even with both values, this version reports `ARMED_NOT_IMPLEMENTED` and starts no destructive claim.

## Dry runs and observation

Run `node scripts/cleanup-design-assets.mjs` only with `ASSET_CLEANUP=dry_run`. It records a `DRY_RUN` record and claims/releases candidates without reading or deleting storage. Run `node scripts/verify-asset-cleanup-operations.mjs` to emit sanitized metrics and the advisory enablement checklist. Neither command prints storage keys or credentials.

Before any separate destructive-runner approval, retain at least three clean dry runs across separate operational windows. They must have no unexplained incidents or coverage failures, DesignAsset consistency must be clean, and current database and object-store restore verification must be attested through `ASSET_BACKUP_RESTORE_VERIFIED_AT`.

## Retention and approval

The approved initial policy is centralized in `.env.example`: 24-hour PENDING safety grace, 60-day READY unused-source grace, 90-day unpaid Design retention, 180-day CheckoutIntent retention, 30-day paid-source overlap after verified READY source-copy coverage, seven-year ProductionArtifact and lifecycle-audit retention, one-year tombstone retention, and 90-day database/object-backup retention. Retention age never overrides DesignAsset, active-checkout, paid-artifact, integrity, or claim protections. Set `ASSET_RETENTION_APPROVAL=approved` only after business/legal approval; the checklist otherwise fails.

## Pause, recovery, and rollback

To pause immediately, set `ASSET_CLEANUP=disabled` and redeploy/restart the worker environment. No new destructive claims may start. Existing `DELETING` state is retained for the future recovery path; do not manually delete rows or objects. The test-only recovery workflow may complete a verified owned absence or retain retry state, but production has no destructive worker.

For retryable storage failures, leave cleanup disabled, preserve retry metadata, investigate provider health, and rerun read-only verification. For integrity, PARTIAL representation, paid-artifact coverage, or database-finalization failures, stop all cleanup work, preserve evidence, verify backup/restore, run the integrity manifest and paid-artifact coverage checks, and escalate to the designated on-call owner (**contact to be supplied**).

Rollback is `enabled` to `disabled`: remove the confirmation value, set the kill switch to disabled, restart, verify the operational checklist reports `PAUSED`, and confirm no new claims/events appear. This does not delete ProductionArtifacts or alter customer orders.

## Pre-enable checklist

The advisory checklist requires Phase 3B tests, current database and R2 restore evidence, clean paid-artifact coverage, clean DesignAsset consistency, repeated clean dry runs, no integrity incidents, monitoring/alerts, this runbook, approved retention, a configured confirmation gate, and a tested kill switch. A PASS is not authorization and never enables cleanup automatically.
