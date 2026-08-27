import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("admin order artwork download CTA and legacy route are present", () => {
  const component = readFileSync("components/admin/AdminOrderDesigns.tsx", "utf8");
  const route = readFileSync("app/api/admin/orders/[orderId]/items/[orderItemId]/source-artwork/[sourceAssetId]/route.ts", "utf8");
  assert.match(component, /Download Custom Artwork/);
  assert.match(component, /source-artwork/);
  assert.match(component, /admin-download-artwork/);
  assert.match(component, /button button-dark admin-download-artwork/);
  assert.match(component, /previewUrlForLayer/);
  assert.match(component, /sourceArtworkUrl\(orderId, orderItemId, reference\.sourceAssetId, true\)/);
  assert.match(component, /Artwork preview unavailable — source file can still be downloaded\./);
  assert.doesNotMatch(component, /Order-owned artwork preview unavailable\./);
  assert.match(route, /ORDERS_ARTIFACTS_READ/);
  assert.match(route, /Content-Disposition/);
  assert.match(route, /const preview = request\.nextUrl\.searchParams\.get\("preview"\)/);
  assert.match(route, /preview \? "inline"/);
});

test("legacy download route stays admin-only and order-pinned", () => {
  const route = readFileSync("app/api/admin/orders/[orderId]/items/[orderItemId]/source-artwork/[sourceAssetId]/route.ts", "utf8");
  assert.match(route, /requireAdminApiPermission/);
  assert.match(route, /orderItemId, sourceAssetId, orderItem: \{ orderId \}/);
  assert.match(route, /designAssetStorage\(\)\.read\(asset\.storageKey\)/);
  assert.doesNotMatch(route, /public/i);
  const jsonResponses = route.split("\n").filter((line) => line.includes("NextResponse.json")).join("\n");
  assert.doesNotMatch(jsonResponses, /storageKey/);
});

test("admin source artwork UI separates multiple downloads from metadata", () => {
  const component = readFileSync("components/admin/AdminOrderDesigns.tsx", "utf8");
  const css = readFileSync("app/globals.css", "utf8");
  assert.match(component, /downloads\.map/);
  assert.match(component, /admin-source-artwork-list/);
  assert.match(component, /admin-source-artwork-meta/);
  assert.match(css, /\.admin-source-artwork-list li\{display:flex/);
  assert.match(css, /\.admin-download-artwork:hover,\s*\.admin-download-artwork:focus-visible/);
  assert.ok(css.includes("@media(max-width:700px)") && css.includes(".admin-download-artwork{width:100%}"));
});
