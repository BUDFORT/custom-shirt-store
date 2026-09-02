import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveTemplateMockup } from "../lib/customizer/mockup.ts";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

const area = (printAreaKey: string, surfaceKey: string) => ({
  printAreaKey,
  displayName: printAreaKey,
  surfaceKey,
  physicalWidthMm: 127,
  physicalHeightMm: 203.2,
  normalizedBounds: { x: 0.1, y: 0.12, width: 0.8, height: 0.76 },
  safeZone: null,
  bleedZone: null,
});

const template = {
  id: "template-mylar-5x8-v1",
  templateKey: "MYLAR-5X8-V1",
  version: 1,
  productFamily: "PRINTED_PACKAGING" as const,
  displayName: "Mylar 5x8",
  physicalWidthMm: 127,
  physicalHeightMm: 203.2,
  customerMockups: {
    surfaces: {
      front: { assetUrl: "/mockups/mylar-5x8-front.png", calibration: { x: 0.12, y: 0.13, width: 0.74, height: 0.71 } },
      back: { assetUrl: "/mockups/mylar-5x8-back.png", calibration: { x: 0.1, y: 0.11, width: 0.78, height: 0.72 } },
    },
  },
  printAreas: [area("mylar-5x8-front-v1", "front"), area("mylar-5x8-back-v1", "back")],
} as const;

test("customerMockups persistence source is the template model", async () => {
  const schema = await read("prisma/schema.prisma");
  const repo = await read("lib/admin/customization/templates/repository.ts");
  assert.match(schema, /customerMockups\s+Json\?/);
  assert.match(repo, /customerMockups:\s*true/);
});

test("configured Mylar front and back resolve from template authority", () => {
  const front = resolveTemplateMockup(template, template.printAreas[0]);
  const back = resolveTemplateMockup(template, template.printAreas[1]);
  assert.equal(front.assetUrl, "/mockups/mylar-5x8-front.png");
  assert.equal(back.assetUrl, "/mockups/mylar-5x8-back.png");
  assert.equal(front.isLegacyFallback, false);
  assert.equal(back.isLegacyFallback, false);
  assert.deepEqual(front.placement, { x: 0.12, y: 0.13, width: 0.74, height: 0.71 });
  assert.deepEqual(back.placement, { x: 0.1, y: 0.11, width: 0.78, height: 0.72 });
});

test("configured Mylar bypasses legacy tee fallback", async () => {
  const source = await read("lib/customizer/mockup.ts");
  assert.match(source, /heavyweightCoreTeeLegacy/);
  assert.match(source, /isLegacyFallback: false/);
  assert.match(source, /if \(template\.productFamily === "APPAREL" && productHandle === "heavyweight-core-tee"\)/);
});
