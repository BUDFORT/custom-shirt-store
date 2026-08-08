# Prisma migration replay verification

Use a disposable, empty PostgreSQL database whose name ends in `_test` or `-test`. Never use the development database. The verification command refuses the development URL, a non-test database name, or a database whose `public` schema already contains tables.

Set `MIGRATION_TEST_DATABASE_URL` to the disposable database and run:

```sh
pnpm prisma:verify-replay
```

The command applies every committed migration with `prisma migrate deploy`, validates the Prisma schema, checks migration status, verifies that the migrated database has no diff from `prisma/schema.prisma`, opens a basic PostgreSQL connection, and checks key tables and indexes. CI should provision a new empty PostgreSQL database for each run and drop it afterward.

The migration `20260807100416_expand_payment_event_identity` was historically applied after `20260807160000_add_payment_reconciliation` on the original development database even though its name sorts earlier. Its premature `receivedAt` index creation was removed so empty-database replay is valid. `20260807200000_restore_payment_event_received_at_index` creates the index after the column exists and is idempotent for databases that already have it.

Because `20260807100416_expand_payment_event_identity` was already recorded on the original development database, this repair changes that migration's checksum. Do not use `prisma migrate resolve` to conceal the mismatch and do not reset a database containing data. Existing databases remain structurally correct; coordinate an explicit pre-production baseline before relying on `prisma migrate dev` against such a database.

## Existing development database reconciliation

The database checksums for the following migrations match their LF-terminated Git blobs exactly. Apparent local differences are CRLF working-tree conversion only, not SQL changes:

- `20260805025715_init`
- `20260805031347_add_product_images`
- `20260805150000_add_stripe_webhook_orders`
- `20260805183000_add_admin_orders_foundation`

`.gitattributes` pins all migration SQL to LF to prevent those platform-only checksum differences. Do not edit or resolve these four migrations.

The checksum difference for `20260807100416_expand_payment_event_identity` is semantic: the premature index statement was removed. The original development database nevertheless has the intended index because it applied `20260807160000_add_payment_reconciliation` first and then the original index migration. A read-only Prisma diff confirms that its schema matches `prisma/schema.prisma`; the tail migration is pending only as migration history.

Before future schema development, use this pre-production reconciliation procedure:

1. Preserve the current database unchanged as a backup. Export any development data that must be retained.
2. Provision a new empty development database rather than resetting the existing one.
3. Run `pnpm prisma:verify-replay` against a disposable verification database, then `prisma migrate deploy` against the new development database.
4. Seed the new database. If development data is genuinely required, restore application data only after validating foreign-key order and row counts; do not restore `_prisma_migrations`.
5. Confirm `prisma migrate status`, a zero `prisma migrate diff`, application smoke tests, and guarded database tests before switching `DATABASE_URL`.
6. Retain the old database until the replacement is accepted, then retire it through the normal backup policy.

This is safer than manually repairing checksums or using `prisma migrate resolve`: resolve can record a baseline or failed-migration outcome, but it does not make changed SQL for an already-successful migration equivalent to what ran. A history squash is unnecessary because the corrected committed history now replays cleanly.

## 2026-08-08 development replacement

The original `customshirtstore` database was retained unchanged as the backup/reference. A separate empty `customshirtstore_dev_replacement` database was provisioned from the corrected migration history, then verified with `prisma migrate status`, `prisma validate`, and a zero schema diff.

Only catalog application data was selectively migrated in foreign-key order: 3 categories, 6 products, 81 product variants, 81 inventory records, and no product images. Orders, payments, checkout intents, customers, designs, uploaded assets, production artifacts, secrets, and `_prisma_migrations` were deliberately not copied. The local development `DATABASE_URL` was then switched to the replacement database. New developers and CI must provision from the corrected migration history; never copy the old `_prisma_migrations` table.
