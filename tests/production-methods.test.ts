import test from "node:test";
import assert from "node:assert/strict";
import { CONTROLLED_PRODUCTION_METHOD_CODES } from "../lib/production-methods/types.ts";
import { readFile } from "node:fs/promises";

test("production methods use a controlled vocabulary", () => {
  assert.ok(CONTROLLED_PRODUCTION_METHOD_CODES.includes("PRINTED_PACKAGING"));
  assert.equal(new Set(CONTROLLED_PRODUCTION_METHOD_CODES).size, CONTROLLED_PRODUCTION_METHOD_CODES.length);
});

test("production method repository is server-only and bounded", async () => {
  const source = await readFile(new URL("../lib/production-methods/repository.ts", import.meta.url), "utf8");
  assert.match(source, /server-only/);
  assert.match(source, /take:100/);
  assert.match(source, /take:50/);
  assert.doesNotMatch(source, /productFamily/);
});
