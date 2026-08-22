import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("reconciliation reporting is bounded and read-only",()=>{const source=readFileSync("lib/admin/inventory/reconciliation.ts","utf8");const route=readFileSync("app/api/admin/inventory/reconciliation/route.ts","utf8");assert.match(source,/take:pageSize/);assert.match(source,/MISMATCH/);assert.equal(source.includes("inventory.update"),false);assert.equal(source.includes("inventory.delete"),false);assert.match(route,/requireAdminApi/);});
