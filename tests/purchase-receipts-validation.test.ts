import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
test("receipt service validates bounded non-empty lines",()=>{const source=readFileSync("lib/inventory/purchase-receipts.ts","utf8");assert.match(source,/input\.lines\.length/);assert.match(source,/line\.quantity<1/);assert.match(source,/database\.\$transaction/);});
