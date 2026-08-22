# Purchasing receipts

Purchase receipts are append-only operational records. Creating a receipt updates each existing inventory balance and creates a linked `RECEIPT` inventory transaction in one Prisma transaction.

Integration tests require `RUN_DATABASE_TESTS=1` and a `TEST_DATABASE_URL` that targets an isolated test database. They never use the development database. Receipt records and ledger entries are not edited or deleted by the application.
