import test from "node:test";
import assert from "node:assert/strict";
import { parseSaveDesign } from "../lib/designs/request.ts";

const base = {
  productId: "product-1",
  variantId: "variant-1",
  schemaVersion: 2,
  templateId: "template-1",
  templateVersion: 4,
  productFamily: "PRINTED_PACKAGING" as const,
};

test("design parser accepts artwork and text layers on separate surfaces", () => {
  const parsed = parseSaveDesign({
    ...base,
    surfaces: [
      { printAreaKey: "front-main-v1", layers: [{ type: "artwork", assetId: "asset-1", x: 10, y: 12, width: 20, height: 18, rotationDeg: 5, name: "Front art", visible: true }] },
      { printAreaKey: "back-main-v1", layers: [{ type: "text", text: "Back copy", fontId: "inter", fontSize: 18, color: "#111111", textAlign: "center", x: 8, y: 10, width: 30, height: 12, rotationDeg: 0, name: "Back text", visible: true }] },
    ],
  });
  assert.equal("surfaces" in parsed, true);
  if ("surfaces" in parsed) {
    assert.equal(parsed.surfaces.length, 2);
    assert.equal("assetId" in parsed.surfaces[0].layers[0], true);
    assert.equal(parsed.surfaces[1].layers[0].type, "text");
  }
});

test("design parser rejects malformed geometry", () => {
  assert.throws(() => parseSaveDesign({
    ...base,
    surfaces: [{ printAreaKey: "front-main-v1", layers: [{ type: "artwork", assetId: "asset-1", x: Number.NaN, y: 12, width: 20, height: 18 }] }],
  }), /A design layer is invalid/);
});
