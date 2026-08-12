import "dotenv/config.js";

import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import pg from "pg";

const testUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const developmentUrl = process.env.DATABASE_URL;

if (!testUrl) {
  throw new Error("MIGRATION_TEST_DATABASE_URL is required.");
}
if (testUrl === developmentUrl) {
  throw new Error("MIGRATION_TEST_DATABASE_URL must not equal DATABASE_URL.");
}

const parsed = new URL(testUrl);
const databaseName = parsed.pathname.replace(/^\//, "");
if (!/(^|[_-])test$/i.test(databaseName)) {
  throw new Error("The migration replay database name must end in _test or -test.");
}

const client = new pg.Client({ connectionString: testUrl });
await client.connect();

try {
  const existing = await client.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' LIMIT 1",
  );
  if (existing.rowCount !== 0) {
    throw new Error("Migration replay requires a completely empty public schema.");
  }
} finally {
  await client.end();
}

const command = path.join(
  process.cwd(),
  "node_modules",
  "prisma",
  "build",
  "index.js",
);
const childEnv = { ...process.env, DATABASE_URL: testUrl };

function prisma(...args) {
  const result = spawnSync(process.execPath, [command, ...args], {
    env: childEnv,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`prisma ${args.join(" ")} failed with exit code ${result.status}.`);
  }
}

prisma("migrate", "deploy");
prisma("validate");
prisma("migrate", "status");
prisma(
  "migrate",
  "diff",
  "--from-config-datasource",
  "--to-schema",
  "prisma/schema.prisma",
  "--exit-code",
);

const expectedTables = [
  "Product",
  "ProductVariant",
  "Design",
  "UploadedAsset",
  "CheckoutIntent",
  "PaymentRecord",
  "PaymentEvent",
  "Order",
  "OrderItem",
  "ProductionArtifact",
  "DesignAsset",
  "AssetCleanupRun",
  "AssetCleanupExecutionLease",
  "AssetLifecycleEvent",
  "OrderItemAssetReference",
];
const expectedIndexes = [
  "Product_slug_key",
  "ProductVariant_sku_key",
  "ProductVariant_productId_color_size_key",
  "CheckoutIntent_correlationId_key",
  "PaymentRecord_checkoutIntentId_key",
  "PaymentRecord_stripePaymentIntentId_key",
  "PaymentEvent_stripeEventId_key",
  "PaymentEvent_stripeCheckoutSessionId_receivedAt_idx",
  "Order_paymentRecordId_key",
  "ProductionArtifact_storageKey_key",
  "ProductionArtifact_orderItemId_kind_logicalKey_key",
  "DesignAsset_assetId_designId_idx",
  "UploadedAsset_cleanupState_cleanupClaimedAt_idx",
  "AssetLifecycleEvent_assetId_createdAt_idx",
  "AssetLifecycleEvent_runId_createdAt_idx",
  "AssetCleanupExecutionLease_expiresAt_idx",
  "OrderItemAssetReference_sourceAssetId_sha256_idx",
  "OrderItemAssetReference_orderItemId_logicalKey_idx",
  "OrderItemAssetReference_orderItemId_sourceAssetId_sha256_key",
  "UploadedAsset_cleanupState_deleteNextRetryAt_idx",
];

const smokeClient = new pg.Client({ connectionString: testUrl });
await smokeClient.connect();
try {
  await smokeClient.query("SELECT 1");
  const tables = await smokeClient.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY($1::text[])",
    [expectedTables],
  );
  const indexes = await smokeClient.query(
    "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname = ANY($1::text[])",
    [expectedIndexes],
  );
  const counters = await smokeClient.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'AssetCleanupRun' AND column_name = ANY($1::text[])",
    [["tombstoned", "retryableFailures", "integrityFailures", "operatorReview", "bytesDeleted", "staleClaimsReclaimed"]],
  );
  const presentTables = new Set(tables.rows.map(({ tablename }) => tablename));
  const presentIndexes = new Set(indexes.rows.map(({ indexname }) => indexname));
  const missingTables = expectedTables.filter((name) => !presentTables.has(name));
  const missingIndexes = expectedIndexes.filter((name) => !presentIndexes.has(name));
  const presentCounters = new Set(counters.rows.map(({ column_name }) => column_name));
  const expectedCounters = ["tombstoned", "retryableFailures", "integrityFailures", "operatorReview", "bytesDeleted", "staleClaimsReclaimed"];
  const missingCounters = expectedCounters.filter((name) => !presentCounters.has(name));
  if (missingTables.length || missingIndexes.length || missingCounters.length) {
    throw new Error(
      `Schema smoke test failed. Missing tables: ${missingTables.join(", ") || "none"}. Missing indexes: ${missingIndexes.join(", ") || "none"}. Missing counters: ${missingCounters.join(", ") || "none"}.`,
    );
  }
  console.log(
    `Migration replay verified: ${expectedTables.length} key tables and ${expectedIndexes.length} key indexes present.`,
  );
} finally {
  await smokeClient.end();
}
