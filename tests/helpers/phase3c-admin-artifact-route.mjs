import { createHash, scryptSync } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { config as loadEnv } from "dotenv";

loadEnv({ quiet: true });

const targetDatabase = "customshirtstore_phase3c_cross_test";
const sourceUrl = process.env.DATABASE_URL;
if (!sourceUrl) throw new Error("DATABASE_URL is required to derive the isolated Phase 3C connection.");
const isolatedUrl = new URL(sourceUrl);
isolatedUrl.pathname = `/${targetDatabase}`;
if (isolatedUrl.pathname !== `/${targetDatabase}`) throw new Error("Refusing to start against a non-isolated database.");

const syntheticSalt = "706861736533632d726f7574652d7361";
const syntheticHash = scryptSync("phase3c-route-harness-password", Buffer.from(syntheticSalt, "hex"), 64).toString("hex");
const env = {
  ...process.env,
  DATABASE_URL: isolatedUrl.toString(),
  TEST_DATABASE_URL: isolatedUrl.toString(),
  RUN_DATABASE_TESTS: "1",
  ADMIN_AUTH: "enabled",
  ADMIN_BOOTSTRAP_EMAIL: "phase3c-admin@example.test",
  ADMIN_BOOTSTRAP_PASSWORD_HASH: `scrypt$16384$8$1$${syntheticSalt}$${syntheticHash}`,
  ADMIN_SESSION_SECRET: "phase3c-route-harness-session-secret-at-least-32-bytes",
};
const baseUrl = "http://127.0.0.1:3101";
const helper = "tests/helpers/phase3c-admin-session.ts";
const nextEnv = { ...env, ADMIN_BOOTSTRAP_PASSWORD_HASH: env.ADMIN_BOOTSTRAP_PASSWORD_HASH.replaceAll("$", "\\$") };

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: process.cwd(), env, stdio: ["ignore", "pipe", "pipe"], ...options });
    let stdout = "", stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`Child process failed (${code}): ${stderr}`)));
  });
}

async function waitForServer() {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    try { await fetch(`${baseUrl}/does-not-exist`); return; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); }
  }
  throw new Error(`Timed out waiting for isolated Next.js server startup: ${serverOutput}`);
}

const nodeOptions = ["--conditions=react-server", "--experimental-loader", "./tests/helpers/phase3c-alias-loader.mjs", "--experimental-strip-types"];
const created = await run(process.execPath, [...nodeOptions, helper], { env: { ...env, PHASE3C_ADMIN_SESSION_ACTION: "create" } });
const fixture = JSON.parse(created.stdout);
let server;
let serverOutput = "";
try {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", "3101"], { cwd: process.cwd(), env: nextEnv, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { serverOutput += chunk; });
  server.stderr.on("data", (chunk) => { serverOutput += chunk; });
  await waitForServer();

  const path = `/api/admin/orders/${fixture.orderId}/items/${fixture.orderItemId}/artifacts/${fixture.artifactId}`;
  const unauthenticated = await fetch(`${baseUrl}${path}`);
  const authenticated = await fetch(`${baseUrl}${path}`, { headers: { Cookie: `threadform-admin-session=${fixture.token}` } });
  const authenticatedDiagnostic = authenticated.clone();
  const wrongScope = await fetch(`${baseUrl}/api/admin/orders/wrong_order_82873744334e40b2/items/${fixture.orderItemId}/artifacts/${fixture.artifactId}`, { headers: { Cookie: `threadform-admin-session=${fixture.token}` } });
  const bytes = new Uint8Array(await authenticated.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const valid = unauthenticated.status === 401 && authenticated.status === 200 && wrongScope.status === 404 &&
    sha256 === fixture.sha256 && authenticated.headers.get("content-type") === fixture.contentType &&
    authenticated.headers.get("cache-control") === "private, no-store" && authenticated.headers.get("x-content-type-options") === "nosniff" &&
    (authenticated.headers.get("content-disposition") ?? "").startsWith("attachment;");
  if (!valid) throw new Error(JSON.stringify({
    unauthenticatedStatus: unauthenticated.status,
    authenticatedStatus: authenticated.status,
    wrongScopeStatus: wrongScope.status,
    hashMatches: sha256 === fixture.sha256,
    contentTypeMatches: authenticated.headers.get("content-type") === fixture.contentType,
    cacheControl: authenticated.headers.get("cache-control"),
    nosniff: authenticated.headers.get("x-content-type-options"),
    hasAttachment: (authenticated.headers.get("content-disposition") ?? "").startsWith("attachment;"),
    authenticatedError: authenticated.headers.get("content-type")?.includes("application/json") ? await authenticatedDiagnostic.json() : undefined,
  }));
  process.stdout.write(JSON.stringify({ unauthenticated: "PASS", authenticated: "PASS", wrongScope: "PASS", headers: "PASS", byteIntegrity: "PASS" }));
} finally {
  if (server && !server.killed) {
    server.stdout.destroy();
    server.stderr.destroy();
    server.kill("SIGKILL");
    await Promise.race([once(server, "close"), new Promise((resolve) => setTimeout(resolve, 2_000))]);
  }
  await run(process.execPath, [...nodeOptions, helper], { env: { ...env, PHASE3C_ADMIN_SESSION_ACTION: "remove", PHASE3C_ADMIN_SESSION_ID: fixture.sessionId } });
}
