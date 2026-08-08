import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { assetLifecycleMode, dryRunDesignAssetBackfill } from "../lib/designs/asset-lifecycle.ts";
import { canonicalDesign } from "../lib/designs/canonical.ts";

test("lifecycle mode permits disabled, dry-run, and non-destructive repair", () => {
  assert.equal(assetLifecycleMode({}), "disabled");
  assert.equal(assetLifecycleMode({ ASSET_RECONCILIATION: "dry_run" }), "dry_run");
  assert.equal(assetLifecycleMode({ ASSET_RECONCILIATION: "repair" }), "repair");
  assert.throws(() => assetLifecycleMode({ ASSET_RECONCILIATION: "enabled" }));
});

test("dry run reports proposed joins without writing", async () => {
  const previous = process.env.ASSET_RECONCILIATION;
  process.env.ASSET_RECONCILIATION = "dry_run";
  let writes = 0;
  const configuration = canonicalDesign({ front: { layers: [{ assetId: "asset-1", x: 10, y: 10, width: 20, height: 20 }] }, back: { layers: [] } });
  const db = { design: { findMany: async () => [{ id: "design-1", ownerKeyHash: "owner", configuration, assetMemberships: [] }] }, uploadedAsset: { findMany: async () => [{ id: "asset-1", ownerKeyHash: "owner", status: "READY", sha256: "a".repeat(64) }] }, designAsset: { createMany: async () => { writes++; } } } as unknown as PrismaClient;
  try {
    const report = await dryRunDesignAssetBackfill(db);
    assert.equal(report.proposedRelationships, 1);
    assert.equal(report.inconsistent, 1);
    assert.equal(writes, 0);
  } finally { if (previous === undefined) delete process.env.ASSET_RECONCILIATION; else process.env.ASSET_RECONCILIATION = previous; }
});

test("Phase 1 lifecycle implementation contains no cleanup deletion path", () => {
  const source = readFileSync(new URL("../lib/designs/asset-lifecycle.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\.delete(?:Many)?\s*\(|\.remove\s*\(/);
});
