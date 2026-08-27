import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route=readFileSync(new URL("../app/api/admin/orders/[orderId]/items/[orderItemId]/artifacts/[artifactId]/route.ts",import.meta.url),"utf8"),ui=readFileSync(new URL("../components/admin/AdminOrderDesigns.tsx",import.meta.url),"utf8");
test("artifact route authenticates before lookup and scopes order, item, and artifact",()=>{assert.ok(route.indexOf("requireAdminApi")<route.indexOf("productionArtifact.findFirst"));assert.match(route,/id:artifactId,orderItemId,status:"READY",orderItem:\{orderId\}/);assert.doesNotMatch(route,/uploadedAsset|design-assets\/\$\{/);});
test("download is private, no-store, integrity checked, and storage keys stay server-only",()=>{assert.match(route,/private, no-store/);assert.match(route,/nosniff/);assert.match(route,/hashArtifactBytes/);assert.match(route,/Content-Disposition/);assert.doesNotMatch(ui,/storageKey/);});
test("admin calls Stage A order-owned source artwork and exposes readiness",()=>{assert.match(ui,/Order-owned source artwork/);assert.doesNotMatch(ui,/print-ready|rendered production/i);assert.match(ui,/Production readiness/);assert.match(ui,/sourceAssetId/);assert.match(ui,/artifact\.status\s*===\s*"READY"/);assert.match(ui,/artifactPreviewUrl/);assert.match(ui,/sourceArtworkUrl/);assert.match(ui,/Artwork preview unavailable — source file can still be downloaded/);assert.doesNotMatch(ui,/Order-owned artwork preview unavailable/);assert.doesNotMatch(ui,/\/api\/admin\/design-assets\//);assert.doesNotMatch(ui,/uploadedAsset/);});

test("only READY raster artifacts can be served inline for an admin preview",()=>{assert.match(route,/request\.nextUrl\.searchParams\.get\("preview"\)===\"1\"/);assert.match(route,/\["image\/png","image\/jpeg"\]/);assert.match(route,/disposition=preview\?"inline"/);});
