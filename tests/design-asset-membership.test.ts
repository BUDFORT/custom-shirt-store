import test from "node:test";
import assert from "node:assert/strict";
import { assetIdsFromConfiguration, compareAssetMembership } from "../lib/designs/asset-membership.ts";
import { canonicalDesign } from "../lib/designs/canonical.ts";

const configuration = canonicalDesign({
  front: { layers: [{ assetId: "asset-b", x: 10, y: 10, width: 20, height: 20 }, { assetId: "asset-a", x: 30, y: 30, width: 20, height: 20 }] },
  back: { layers: [{ assetId: "asset-a", x: 10, y: 10, width: 20, height: 20 }] },
});

test("canonical membership is unique and reports repeated layers", () => {
  assert.deepEqual(assetIdsFromConfiguration(configuration), { assetIds: ["asset-a", "asset-b"], duplicateLayerReferences: 1 });
});

test("membership comparison reports missing and extra relationships", () => {
  assert.deepEqual(compareAssetMembership(configuration, ["asset-a", "asset-c"]), {
    expected: ["asset-a", "asset-b"], actual: ["asset-a", "asset-c"], missing: ["asset-b"], extra: ["asset-c"], duplicateLayerReferences: 1, consistent: false,
  });
});
