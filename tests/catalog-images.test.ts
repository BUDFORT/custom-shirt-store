import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MAX_CATALOG_IMAGE_BYTES, parseCatalogImageDimensions } from "../lib/catalog-images/validation.ts";

test("catalog image validator supports png jpeg and webp headers", () => {
  const png = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0,0,0,0,0,0,0,0,2,0,0,0,3,0,0,0,0]);
  const jpeg = Buffer.from([0xff,0xd8,0xff,0xc0,0x00,0x11,0x08,0x00,0x03,0x00,0x02,0x03,0x01,0x11,0x00,0x02,0x11,0x01,0x03,0x11,0x01,0xff,0xd9]);
  const webp = Buffer.alloc(30);
  webp.write("RIFF", 0, "ascii");
  webp.write("WEBP", 8, "ascii");
  webp.write("VP8X", 12, "ascii");
  assert.deepEqual(parseCatalogImageDimensions(png, "image/png"), { width: 2, height: 3 });
  assert.deepEqual(parseCatalogImageDimensions(jpeg, "image/jpeg"), { width: 2, height: 3 });
  assert.deepEqual(parseCatalogImageDimensions(webp, "image/webp"), { width: 1, height: 1 });
  assert.equal(MAX_CATALOG_IMAGE_BYTES, 8 * 1024 * 1024);
});

test("catalog image manager exposes reorder and webp upload controls", async () => {
  const [component, route] = await Promise.all([
    readFile(new URL("../components/admin/AdminProductImageManager.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/catalog/[productId]/images/[imageId]/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(component, /Move Up/);
  assert.match(component, /Move Down/);
  assert.match(component, /image\/webp/);
  assert.match(route, /direction === "up" \|\| body\.direction === "down"/);
});
