import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("inventory admin is read-only and protected",()=>{const page=readFileSync("app/admin/inventory/page.tsx","utf8");assert.match(page,/requireAdmin\(\)/);assert.match(page,/INVENTORY_READ/);assert.doesNotMatch(page,/update|delete|adjust/i);});
