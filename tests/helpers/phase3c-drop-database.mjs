import { Client } from "pg";
import { config as loadEnv } from "dotenv";

loadEnv({ quiet: true });
const target = "customshirtstore_phase3c_cross_test";
const source = process.env.DATABASE_URL;
if (!source) throw new Error("DATABASE_URL is required.");
const connection = new URL(source);
connection.pathname = "/postgres";
const client = new Client({ connectionString: connection.toString() });
await client.connect();
try {
  const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [target]);
  if (exists.rowCount !== 1) throw new Error("The retained isolated database was not found.");
  await client.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", [target]);
  await client.query(`DROP DATABASE "${target}"`);
  const removed = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [target]);
  if (removed.rowCount !== 0) throw new Error("The isolated database remains after teardown.");
  process.stdout.write(JSON.stringify({ databaseTeardown: "PASS" }));
} finally {
  await client.end();
}
