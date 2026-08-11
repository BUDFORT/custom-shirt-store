# Production private object storage and restore

## Status and safety boundary

This repository supports a server-only, private S3-compatible storage adapter for custom-design source artwork and order-owned `ProductionArtifact` objects. Cloudflare R2 is supported through its S3-compatible HTTPS endpoint; the application domain does not depend on an R2-specific API.

This change does **not** enable destructive cleanup. `ASSET_CLEANUP=enabled` remains rejected, no production cleanup scheduler or route exists, and `deleteVerified` is only exercised through isolated tests.

## Configuration

Use `DESIGN_STORAGE_DRIVER="s3"` only with all of the following server-only values:

```dotenv
DESIGN_S3_ENDPOINT="https://ACCOUNT_ID.r2.cloudflarestorage.com"
DESIGN_S3_REGION="auto"
DESIGN_S3_BUCKET="threadform-private"
DESIGN_S3_PREFIX="threadform"
DESIGN_S3_ACCESS_KEY_ID="REPLACE_ME"
DESIGN_S3_SECRET_ACCESS_KEY="REPLACE_ME"
DESIGN_S3_FORCE_PATH_STYLE="true"
```

The endpoint must be HTTPS with no embedded credentials, and the adapter fails closed if a required value is absent or malformed. The local driver remains unavailable in production. No browser DTO, public URL, metadata field, or client bundle receives the bucket, object key, or credentials.

Provider settings must also enforce a private bucket: disable anonymous list/read access and public bucket domains, grant a server-side credential only the required bucket/prefix permissions, require TLS, and configure encryption at rest. Application code cannot prove provider IAM, retention, replication, or encryption settings; these are deployment review requirements.

## Object representation and access

The adapter stores one immutable object per server-generated domain key under the configured prefix. Object metadata contains the accepted SHA-256. It never treats an S3 ETag as a checksum.

| Domain key class | Purpose | Lifecycle |
| --- | --- | --- |
| `quarantine/...` | incomplete upload handling | temporary only |
| `ready/...` | READY source artwork | retained until separately eligible |
| `orders/.../artifacts/...` | paid order-owned source copy | highest retention; never lifecycle-expire automatically |

The existing authenticated server proxy remains the access path for paid artwork. There are no presigned or permanent public URLs.

For object storage, `PRESENT` means one readable object whose byte length, content type, and SHA-256 metadata agree with its actual bytes. `ABSENT` is a definitive not-found response. A one-object representation has no normal partial-sidecar state; provider ambiguity, inconsistent metadata, or transient failures map to `UNAVAILABLE`, never to `ABSENT`.

`writeOnce` uses create-if-absent semantics, then verifies an already-existing object by actual bytes, content type, size, and SHA-256. A mismatch raises an integrity failure rather than overwriting data. `deleteVerified` first validates immutable identity and then requires an immediate `ABSENT` inspection after delete; it remains unreachable from production cleanup paths.

## Backup, manifest, and restore

The server-only `createProductionArtifactIntegrityManifest` report queries artifacts for one protected order and returns artifact ID, expected and actual SHA-256, byte size, content type, stored artifact status, and verification state. It intentionally omits storage keys.

Recommended operational policy (not yet configured by this repository):

- PostgreSQL: daily logical backup plus provider point-in-time recovery, with restore testing at least quarterly.
- READY source objects: daily encrypted backup/replication and a checksum manifest; retention must be approved separately.
- PAID_ORDER / LEGAL_HOLD ProductionArtifacts: separate encrypted backup/replication, independent checksum manifests, and no automatic expiry until an approved legal/fulfillment retention policy exists.

The isolated adapter test creates representative sanitized source and paid-artifact bytes, copies them to an isolated backup prefix, removes only the primary test objects, restores them, and verifies exact SHA-256, size, and content type. It is a real adapter-level checksum restore exercise, but it is not evidence that a deployed R2 bucket or production backup policy exists.

Restore procedure for an approved incident:

1. Freeze destructive operations and identify affected artifacts from protected database records.
2. Restore into an isolated prefix first; do not overwrite live objects.
3. Generate the integrity manifest and compare each expected SHA-256, size, type, and artifact status.
4. Perform an authenticated admin artifact-download check against the isolated recovery environment.
5. Promote the verified objects with an approved, audited copy operation; retain the previous source through the rollback window.
6. Record the operation and re-run paid-artifact coverage before any cleanup decision.

## Local-to-object migration plan

No production migration is performed by this change. An approved migration must enumerate server-owned local keys, copy each object to an isolated object-store prefix with `writeOnce`, compare actual SHA-256/type/size, update only an approved adapter/reference boundary, retain the local source for the rollback window, and produce a protected completion report. It must not bulk-delete local objects.

## Database restore

If `pg_dump` and `pg_restore` plus an isolated PostgreSQL database are available, restore a backup into a new empty test database, run Prisma migration status, and verify `PaymentRecord`, `Order`, `OrderItem`, `ProductionArtifact`, and `OrderItemAssetReference` data. This workspace did not run that exercise unless a verification report explicitly says otherwise; no development database may be overwritten.

### Isolated verification record — 2026-08-11

Two disposable databases ending in `_test` were created: one source and one empty restore target. All thirteen migrations were applied to the source and the catalog seed was run. The complete guarded suite was then run serially against that source with `RUN_DATABASE_TESTS=1`; it completed with **240 passed, 0 failed, 0 skipped**. The known webhook concurrency path emitted retryable `P2034` events and completed successfully.

A synthetic customized paid-order fixture was added only to the source database. It included a `CheckoutIntent`, `PaymentRecord`, `PaymentEvent`, paid `Order`, customized `OrderItem`, `OrderItemAssetReference`, READY `ProductionArtifact`, `Design`, `DesignAsset`, and READY `UploadedAsset`, alongside seeded product/variant/inventory data.

Native PostgreSQL 17 `pg_dump --format=custom --no-owner` produced a custom archive of the source database and `pg_restore --no-owner` restored it into the separate target. The local 17 restore client reported one compatibility warning for `SET transaction_timeout = 0` from the newer server dump and returned nonzero, but continued restoring the archive. Direct target-database verification confirmed the fixture `PaymentRecord`, `Order`, `OrderItem`, and `ProductionArtifact` rows survived. This is useful evidence, but a production drill must use client tooling compatible with the production server version and must treat a nonzero restore result as a failed operational restore until rerun cleanly.

The object-storage restore exercise remains the isolated checksum-verified adapter test described above; it is not a deployed provider backup claim. If a database is restored without its matching object backup, if objects are restored without the database, or if timestamps differ, the expected result is an integrity/reconciliation incident—not silent acceptance or replacement of source bytes.

## Remaining operational work

Before production enablement, configure and independently review private-bucket IAM, encryption, backup/replication, retention/legal-hold rules, monitoring/alerts, a protected backup manifest store, and a real isolated-provider restore drill. None of this authorizes destructive cleanup.

## Phase 3C-A cross-system verification record — 2026-08-11

An isolated disposable PostgreSQL database was migrated, schema-checked, seeded, and exercised with a paired synthetic paid-customized fixture and a matching private R2 `SOURCE_COPY` object. The fixture was checked through the server-only production-artifact integrity manifest and paid-artifact coverage service.

The authenticated artifact download was then verified through a dedicated isolated real Next.js process, bound to that disposable database before startup. The real route rejected an unauthenticated request, served the exact authenticated object bytes with private/no-store and nosniff headers, and rejected a valid session paired with an incorrect order scope. The harness used a synthetic test-only administrator session and never used development administrator credentials.

The verification also created a deliberately checksum-mismatched isolated artifact and confirmed that the manifest reported a mismatch. It confirmed that the paid artifact remains valid when its mutable source object is absent, and that the synthetic `CheckoutIntent`, `PaymentRecord`, `PaymentEvent`, paid `Order`, `OrderItem`, `OrderItemAssetReference`, and `ProductionArtifact` graph is coherent. All synthetic R2 objects and the isolated database were removed after verification.

This is a non-production verification record. It does not enable `ASSET_CLEANUP=enabled`, does not authorize destructive cleanup, and does not replace a deployed-provider backup/restore drill or a production operational review.
