import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import pg from "pg";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const e2eEnvPath = resolve(root, ".env.e2e");
const expectedDatabase = "customshirtstore_customizer_e2e_test";
const developmentDatabase = "customshirtstore_dev_replacement";

const databaseName = (value) => new URL(value).pathname.replace(/^\//, "");
const safeIdentity = (value) => {
  const url = new URL(value);
  return { host: url.hostname, port: url.port || "5432", database: databaseName(value), username: decodeURIComponent(url.username) };
};

export function validateCustomizerE2eConfig({ e2e, development }) {
  if (e2e.RUN_CUSTOMIZED_PURCHASE_E2E !== "1") throw new Error(".env.e2e must set RUN_CUSTOMIZED_PURCHASE_E2E=\"1\".");
  if (!e2e.E2E_DATABASE_URL) throw new Error(".env.e2e must set E2E_DATABASE_URL.");
  let e2eDatabase;
  try { e2eDatabase = databaseName(e2e.E2E_DATABASE_URL); } catch { throw new Error("E2E_DATABASE_URL must be a valid URL."); }
  if (!e2eDatabase.endsWith("_test") || e2eDatabase !== expectedDatabase || e2eDatabase === developmentDatabase) throw new Error("E2E_DATABASE_URL must target customshirtstore_customizer_e2e_test.");
  if (development?.DATABASE_URL) {
    let developmentName;
    try { developmentName = databaseName(development.DATABASE_URL); } catch { throw new Error("Project .env DATABASE_URL is invalid."); }
    if (e2e.E2E_DATABASE_URL === development.DATABASE_URL || e2eDatabase === developmentName) throw new Error("E2E_DATABASE_URL must not match the development database.");
  }
  return { e2eDatabase, identity: safeIdentity(e2e.E2E_DATABASE_URL) };
}

const child = (command, args, env, capture = false) => {
  const result = spawnSync(command, args, { cwd: root, env, encoding: "utf8", stdio: capture ? "pipe" : "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed with exit code ${result.status}.`);
  return result.stdout ?? "";
};

async function assertDatabaseIdentity(connectionString) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const { rows } = await client.query("SELECT current_database() AS database, current_user AS username");
    const identity = rows[0];
    if (identity?.database !== expectedDatabase) throw new Error("Connected database identity does not match the approved E2E target.");
    return identity;
  } finally { await client.end(); }
}

async function assertSeeded(connectionString) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const { rows } = await client.query(`SELECT p."defaultCustomizationTemplateId" AS "templateId", v."customizationTemplateId" AS "variantTemplateId", t."templateKey", t."version"
      FROM "Product" p JOIN "ProductVariant" v ON v."productId" = p.id
      LEFT JOIN "ProductCustomizationTemplate" t ON t.id = p."defaultCustomizationTemplateId"
      WHERE p.slug = 'heavyweight-core-tee' AND v.color = 'Bone' AND v.size = 'M'`);
    const row = rows[0];
    if (!row?.templateId || row.variantTemplateId || row.templateKey !== "apparel-standard" || Number(row.version) !== 1) throw new Error("The isolated seed did not create the required product-default template assignment.");
  } finally { await client.end(); }
}

export async function runCustomizerE2e() {
  if (!existsSync(e2eEnvPath)) throw new Error("Missing .env.e2e. Create it with only RUN_CUSTOMIZED_PURCHASE_E2E=\"1\" and E2E_DATABASE_URL for the isolated E2E database.");
  const e2e = dotenv.parse(readFileSync(e2eEnvPath));
  const development = existsSync(resolve(root, ".env")) ? dotenv.parse(readFileSync(resolve(root, ".env"))) : {};
  const config = validateCustomizerE2eConfig({ e2e, development });
  const childEnv = { ...process.env, RUN_CUSTOMIZED_PURCHASE_E2E: "1", E2E_DATABASE_URL: e2e.E2E_DATABASE_URL, DATABASE_URL: e2e.E2E_DATABASE_URL };

  const connected = await assertDatabaseIdentity(e2e.E2E_DATABASE_URL);
  console.log(`E2E database: ${config.identity.database}`);
  console.log(`E2E user: ${connected.username}`);
  console.log(`E2E host: ${config.identity.host}`);

  const prisma = resolve(root, "node_modules/prisma/build/index.js");
  child(process.execPath, [prisma, "migrate", "deploy"], childEnv);
  child(process.execPath, [prisma, "migrate", "status"], childEnv);
  const diff = child(process.execPath, [prisma, "migrate", "diff", "--from-config-datasource", "--to-schema", "prisma/schema.prisma", "--script"], childEnv, true);
  if (!/empty migration/i.test(diff)) throw new Error("E2E schema diff is not zero.");
  await assertDatabaseIdentity(e2e.E2E_DATABASE_URL);
  // Node can execute this type-strippable seed directly. Avoid tsx's temporary
  // directory bootstrap so the isolated launcher remains usable in constrained
  // Windows environments, while retaining the exact same child environment.
  child(process.execPath, ["--experimental-strip-types", "prisma/seed.ts"], childEnv);
  await assertSeeded(e2e.E2E_DATABASE_URL);
  child(process.execPath, [resolve(root, "node_modules/@playwright/test/cli.js"), "test", "customizer-slice-a"], childEnv);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) runCustomizerE2e().catch((error) => { console.error(error.message); process.exitCode = 1; });
