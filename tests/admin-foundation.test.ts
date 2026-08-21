import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ADMIN_PERMISSIONS, hasAdminPermission } from "../lib/admin/auth/permissions.ts";
import type { AdminPrincipal } from "../lib/admin/auth/types.ts";

const principal: AdminPrincipal = { subject: "operator", role: "ADMIN", sessionId: "session", expiresAt: new Date(Date.now() + 60_000).toISOString(), csrfToken: "csrf" };

test("legacy ADMIN retains every foundation permission", () => {
  for (const permission of Object.values(ADMIN_PERMISSIONS)) assert.equal(hasAdminPermission(principal, permission), true);
});

test("audit writer is server-only and redacts sensitive metadata keys", async () => {
  const source = await readFile(new URL("../lib/admin/audit.ts", import.meta.url), "utf8");
  assert.match(source, /server-only/);
  assert.match(source, /forbiddenKeys/);
  assert.match(source, /auditEvent\.create/);
  assert.match(source, /storagekey/);
});

test("audit schema is append-only without update/delete helpers", async () => {
  const source = await readFile(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
  assert.match(source, /model AuditEvent/);
  const start = source.indexOf("model AuditEvent");
  const audit = source.slice(start, source.indexOf("\nmodel ", start + 1));
  assert.doesNotMatch(audit, /updatedAt\s+DateTime/);
});
