import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route=readFileSync(new URL("../app/api/admin/orders/[orderId]/items/[orderItemId]/artifacts/[artifactId]/route.ts",import.meta.url),"utf8"),ui=readFileSync(new URL("../components/admin/AdminOrderDesigns.tsx",import.meta.url),"utf8");
test("artifact route authenticates before lookup and scopes order, item, and artifact",()=>{assert.ok(route.indexOf("requireAdminApi")<route.indexOf("productionArtifact.findFirst"));assert.match(route,/id:artifactId,orderItemId,status:"READY",orderItem:\{orderId\}/);assert.doesNotMatch(route,/uploadedAsset|design-assets\/\$\{/);});
test("download is private, no-store, integrity checked, and storage keys stay server-only",()=>{assert.match(route,/private, no-store/);assert.match(route,/nosniff/);assert.match(route,/hashArtifactBytes/);assert.match(route,/Content-Disposition/);assert.doesNotMatch(ui,/storageKey/);});
test("admin calls Stage A order-owned source artwork and exposes readiness",()=>{assert.match(ui,/Order-owned source artwork/);assert.doesNotMatch(ui,/print-ready|rendered production/i);assert.match(ui,/Production readiness/);assert.match(ui,/artifact\.status\s*===\s*"READY"/);});
