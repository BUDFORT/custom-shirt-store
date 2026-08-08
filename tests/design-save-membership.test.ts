import test from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { saveDesignTransaction } from "../lib/designs/save.ts";
import { canonicalDesign } from "../lib/designs/canonical.ts";

const input = { productId: "product-1", variantId: "variant-1", views: { front: { layers: [{ assetId: "asset-1", x: 10, y: 10, width: 20, height: 20 }, { assetId: "asset-1", x: 40, y: 40, width: 20, height: 20 }] }, back: { layers: [{ assetId: "asset-2", x: 10, y: 10, width: 20, height: 20 }] } } };

function database(options: { failMembership?: boolean; existingMismatch?: boolean } = {}) {
  const state = { designs: [] as Array<{ id: string; configuration: unknown; version: number }>, memberships: [] as Array<{ designId: string; assetId: string }> };
  const db = { $transaction: async (work: (tx: unknown) => Promise<unknown>) => {
    const draft = structuredClone(state);
    const tx = {
      productVariant: { findUnique: async () => ({ id: "variant-1", status: "ACTIVE", product: { id: "product-1", status: "ACTIVE", customizationEligible: true } }) },
      uploadedAsset: { findMany: async () => [{ id: "asset-1", sha256: "a".repeat(64) }, { id: "asset-2", sha256: "b".repeat(64) }] },
      design: {
        findFirst: async () => options.existingMismatch ? { id: "existing", version: 1, configuration: canonicalDesign(input.views), assetMemberships: [] } : null,
        create: async ({ data }: { data: { configuration: unknown } }) => { const row = { id: "design-1", version: 1, configuration: data.configuration }; draft.designs.push(row); return { id: row.id, version: row.version }; },
      },
      designAsset: {
        createMany: async ({ data }: { data: Array<{ designId: string; assetId: string }> }) => { if (options.failMembership) throw new Error("injected"); draft.memberships.push(...data); return { count: data.length }; },
        findMany: async () => draft.memberships.map(({ assetId }) => ({ assetId })),
      },
    };
    const result = await work(tx);
    state.designs = draft.designs; state.memberships = draft.memberships;
    return result;
  } } as unknown as PrismaClient;
  return { db, state };
}

test("save creates one immutable membership per unique asset", async () => {
  const fixture = database();
  assert.deepEqual(await saveDesignTransaction(fixture.db, input, "owner-hash"), { designId: "design-1", version: 1 });
  assert.deepEqual(fixture.state.memberships.map((item) => item.assetId).sort(), ["asset-1", "asset-2"]);
});

test("membership failure rolls back the design transaction", async () => {
  const fixture = database({ failMembership: true });
  await assert.rejects(() => saveDesignTransaction(fixture.db, input, "owner-hash"));
  assert.equal(fixture.state.designs.length, 0);
  assert.equal(fixture.state.memberships.length, 0);
});

test("deduplication fails closed when existing relationships do not match", async () => {
  await assert.rejects(() => saveDesignTransaction(database({ existingMismatch: true }).db, input, "owner-hash"), /integrity check/);
});
