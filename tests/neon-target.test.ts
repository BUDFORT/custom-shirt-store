import test from "node:test";
import assert from "node:assert/strict";
import { isApprovedNeonTarget, requireApprovedNeonTestDatabase } from "../lib/database/neon-target.ts";

const development = "postgresql://user:pass@ep-sweet-sea-ays510iw-pooler.c-5.us-east-2.aws.neon.tech/neondb?sslmode=require";
const testUrl = "postgresql://user:pass@ep-little-feather-ay6453tn-pooler.c-5.us-east-2.aws.neon.tech/neondb?sslmode=require";

test("Neon target guard permits only the approved branch endpoints", () => {
  assert.equal(isApprovedNeonTarget(development, "development"), true);
  assert.equal(isApprovedNeonTarget(testUrl, "test"), true);
  assert.equal(isApprovedNeonTarget(development, "test"), false);
  assert.equal(isApprovedNeonTarget("postgresql://user:pass@192.168.0.189/customshirtstore_dev_replacement", "development"), false);
});

test("destructive test guard rejects development and unknown targets", () => {
  assert.equal(requireApprovedNeonTestDatabase(testUrl, development, "test"), testUrl);
  assert.throws(() => requireApprovedNeonTestDatabase(development, development, "test"));
});
