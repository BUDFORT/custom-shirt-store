import test from "node:test";
import assert from "node:assert/strict";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { acquireProductionCleanupLease, releaseProductionCleanupLease } from "../lib/designs/cleanup-production-runner.ts";

const url = process.env.TEST_DATABASE_URL;
const enabled = process.env.RUN_DATABASE_TESTS === "1" && url !== process.env.DATABASE_URL && !!url && /(?:_|-)test$/i.test(new URL(url).pathname.replace(/^\//, ""));
test("Runner-A lease is single-owner, token-scoped, and recovers after expiry", { skip: !enabled }, async () => {
  const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
  const now = new Date("2026-08-12T12:00:00.000Z");
  try {
    await database.assetCleanupExecutionLease.deleteMany({ where: { key: "production" } });
    const [first, competing] = await Promise.all([acquireProductionCleanupLease(database, "run-a", now, 1000), acquireProductionCleanupLease(database, "run-b", now, 1000)]);
    assert.equal(Number(Boolean(first)) + Number(Boolean(competing)), 1);
    const winner = first ?? competing!;
    assert.equal(await acquireProductionCleanupLease(database, "run-c", now, 1000), null);
    assert.equal(await releaseProductionCleanupLease(database, "run-b", winner.token), false);
    assert.equal(await releaseProductionCleanupLease(database, first ? "run-a" : "run-b", winner.token), true);
    const expired = await acquireProductionCleanupLease(database, "run-d", now, 1); assert.ok(expired);
    const recovered = await acquireProductionCleanupLease(database, "run-e", new Date(now.getTime() + 2), 1000); assert.ok(recovered);
    assert.equal(await releaseProductionCleanupLease(database, "run-e", recovered.token), true);
  } finally { await database.$disconnect(); }
});
