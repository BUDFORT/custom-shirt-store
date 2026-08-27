import test from "node:test";
import assert from "node:assert/strict";
import { adminDesignSnapshot } from "../lib/admin/orders/design-snapshot.ts";

const asset = { id: "asset_1234", fileName: "art.png", contentType: "image/png", sha256: "a".repeat(64) };

test("historical schema 1 snapshots render front and back admin surfaces", () => {
  const design = adminDesignSnapshot({
    designId: "design_v1",
    version: 1,
    configuration: {
      schemaVersion: 1,
      printSchemaVersion: 1,
      views: {
        front: { printArea: { id: "front-chest-v1" }, layers: [{ assetId: asset.id, xBps: 1000, yBps: 2000, widthBps: 3000, heightBps: 4000 }] },
        back: { printArea: { id: "back-standard-v1" }, layers: [] },
      },
    },
    assets: [asset],
  });
  assert.equal(design?.id, "design_v1");
  assert.deepEqual(design?.views.map((view) => [view.name, view.printAreaLabel]), [["Front", "front-chest-v1"], ["Back", "back-standard-v1"]]);
  assert.deepEqual(design?.views[0]?.layers[0], { type: "artwork", assetId: asset.id, x: 10, y: 20, width: 30, height: 40, rotation: 0 });
});

test("current schema 2 snapshots render surface-based artwork and text layers", () => {
  const design = adminDesignSnapshot({
    designId: "design_v2",
    version: 1,
    configuration: {
      schemaVersion: 2,
      printSchemaVersion: 1,
      templateId: "template_123",
      templateVersion: 1,
      productFamily: "APPAREL",
      surfaces: [
        { printAreaKey: "mylar-front-4x5-v1", layers: [{ type: "artwork", assetId: asset.id, xBps: 1100, yBps: 2200, widthBps: 3300, heightBps: 4400, rotationBps: 900 }, { type: "text", text: "Batch 42", fontId: "inter", fontSize: 24, color: "#111", textAlign: "center", xBps: 100, yBps: 200, widthBps: 300, heightBps: 400, rotationBps: 1200 }] },
        { printAreaKey: "mylar-back-4x5-v1", layers: [{ type: "artwork", assetId: asset.id, xBps: 500, yBps: 600, widthBps: 700, heightBps: 800, visible: false }] },
      ],
    },
    assets: [asset],
  }, { "mylar-front-4x5-v1": { x: 20, y: 30, width: 40, height: 50 }, "mylar-back-4x5-v1": { x: 10, y: 15, width: 80, height: 70 } });
  assert.equal(design?.id, "design_v2");
  assert.deepEqual(design?.views.map((view) => [view.name, view.printAreaLabel]), [["Front", "mylar-front-4x5-v1"], ["Back", "mylar-back-4x5-v1"]]);
  assert.deepEqual(design?.views[0]?.layers[0], { type: "artwork", assetId: asset.id, x: 24.4, y: 41, width: 13.2, height: 22, rotation: 9 });
  assert.deepEqual(design?.views[0]?.layers[1], { type: "text", text: "Batch 42", color: "#111", textAlign: "center", fontSize: 24, x: 20.4, y: 31, width: 1.2, height: 2, rotation: 12 });
  assert.equal(design?.views[1]?.layers.length, 0);
});

test("schema 2 normalizes obvious front and back geometry into the print-area bounds", () => {
  const design = adminDesignSnapshot({ designId: "geometry", version: 1, configuration: { schemaVersion: 2, surfaces: [
    { printAreaKey: "front", layers: [{ type: "artwork", assetId: asset.id, xBps: 2000, yBps: 3000, widthBps: 4000, heightBps: 5000, rotationBps: 1500 }] },
    { printAreaKey: "back", layers: [{ type: "artwork", assetId: asset.id, xBps: 1000, yBps: 2000, widthBps: 3000, heightBps: 4000, rotationBps: -500 }] },
  ] }, assets: [asset] }, { front: { x: 10, y: 20, width: 50, height: 60 }, back: { x: 30, y: 10, width: 40, height: 80 } });
  assert.deepEqual(design?.views.map((view) => view.layers[0]), [
    { type: "artwork", assetId: asset.id, x: 20, y: 38, width: 20, height: 30, rotation: 15 },
    { type: "artwork", assetId: asset.id, x: 34, y: 26, width: 12, height: 32, rotation: -5 },
  ]);
});

test("current text-only snapshots still produce an admin custom-design block model", () => {
  const design = adminDesignSnapshot({
    designId: "design_text",
    version: 1,
    configuration: {
      schemaVersion: 2,
      printSchemaVersion: 1,
      templateId: "template_123",
      templateVersion: 1,
      productFamily: "APPAREL",
      surfaces: [{ printAreaKey: "front", layers: [{ type: "text", text: "No upload", fontId: "inter", fontSize: 24, color: "#111", textAlign: "center", xBps: 1000, yBps: 1000, widthBps: 2000, heightBps: 1000 }] }],
    },
    assets: [],
  });
  assert.equal(design?.id, "design_text");
  assert.equal(design?.assets.length, 0);
  assert.deepEqual(design?.views[0]?.layers[0], { type: "text", text: "No upload", color: "#111", textAlign: "center", fontSize: 24, x: 10, y: 10, width: 20, height: 10, rotation: 0 });
});

test("non-custom or malformed snapshots do not produce an admin design", () => {
  assert.equal(adminDesignSnapshot(null), null);
  assert.equal(adminDesignSnapshot({ designId: "design", version: 1, configuration: { schemaVersion: 2, surfaces: [] }, assets: [] }), null);
});
