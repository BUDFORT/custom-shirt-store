import test from "node:test";
import assert from "node:assert/strict";
import { resolveCustomizerSurface, resolveCustomizerSurfaces } from "../lib/customizer/surfaces.ts";

const template = {
  id: "template-mylar",
  templateKey: "MYLAR",
  version: 4,
  productFamily: "PRINTED_PACKAGING" as const,
  displayName: "Mylar",
  physicalWidthMm: 127,
  physicalHeightMm: 203,
  customerMockups: { surfaces: { front: { assetUrl: "/front.png" }, back: { assetUrl: "/back.png" } } },
  printAreas: [
    { printAreaKey: "front-main-v1", displayName: "Mylar Front 4x5 V1", surfaceKey: "FRONT", physicalWidthMm: 100, physicalHeightMm: 120, normalizedBounds: { x: 0, y: 0, width: 1, height: 1 }, safeZone: null, bleedZone: null },
    { printAreaKey: "back-main-v1", displayName: "Mylar Back 4x5 V1", surfaceKey: "BACK", physicalWidthMm: 100, physicalHeightMm: 120, normalizedBounds: { x: 0, y: 0, width: 1, height: 1 }, safeZone: null, bleedZone: null },
  ],
};

test("customer surface authority resolves exactly Front and Back", () => {
  const surfaces = resolveCustomizerSurfaces(template);
  assert.deepEqual(surfaces.map((surface) => surface.label), ["Front", "Back"]);
  assert.equal(surfaces[0].printArea?.displayName, "Mylar Front 4x5 V1");
  assert.equal(surfaces[1].printArea?.displayName, "Mylar Back 4x5 V1");
});

test("surface normalization does not expose raw surface labels to the selector contract", () => {
  assert.equal(resolveCustomizerSurface(template, "FRONT").label, "Front");
  assert.equal(resolveCustomizerSurface(template, "back").label, "Back");
});

test("apparel print-area keys resolve to the configured Front surface", () => {
  const apparel = {
    ...template,
    productFamily: "APPAREL" as const,
    printAreas: [
      { ...template.printAreas[0], printAreaKey: "left-chest-v1", displayName: "Left Chest", surfaceKey: "left-chest-v1" },
      { ...template.printAreas[0], printAreaKey: "center-front-v1", displayName: "Center Front", surfaceKey: "center-front-v1" },
    ],
  };
  const surfaces = resolveCustomizerSurfaces(apparel);
  assert.equal(surfaces[0].printArea?.printAreaKey, "left-chest-v1");
  assert.equal(surfaces[1].printArea, null);
  assert.equal(resolveCustomizerSurface(apparel, "left-chest-v1").label, "Front");
});
