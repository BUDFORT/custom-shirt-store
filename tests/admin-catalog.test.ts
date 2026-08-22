import test from "node:test";
import assert from "node:assert/strict";
import { parseAdminCatalogQuery } from "../lib/admin/catalog/search.ts";
import { readFile } from "node:fs/promises";

test("catalog query parser bounds search, page, and filters", () => {
  const query = parseAdminCatalogQuery(new URLSearchParams("q=%20tee%20&status=ACTIVE&family=APPAREL&customizable=true&page=2&pageSize=100"));
  assert.deepEqual(query, { q: "tee", status: "ACTIVE", family: "APPAREL", category: undefined, customizable: true, page: 2, pageSize: 100 });
  assert.throws(() => parseAdminCatalogQuery(new URLSearchParams(`q=${"x".repeat(101)}`)), /100/);
  assert.throws(() => parseAdminCatalogQuery(new URLSearchParams("status=INVALID")), /status/);
});

test("catalog routes authorize before repository access and expose no mutation controls", async () => {
  const [list, detail] = await Promise.all([
    readFile(new URL("../app/admin/catalog/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/catalog/[productId]/page.tsx", import.meta.url), "utf8"),
  ]);
  assert.ok(list.indexOf("await requireAdmin()") < list.lastIndexOf("requireAdminPermission("));
  assert.ok(detail.indexOf("await requireAdmin()") < detail.lastIndexOf("requireAdminPermission("));
  assert.doesNotMatch(list, /Archive|Delete|Adjust Inventory/);
  assert.doesNotMatch(detail, /Archive|Delete|Adjust Inventory/);
  assert.match(detail, /Edit Product/);
  assert.match(list, /adminCatalogRepository\.list/); assert.match(detail, /adminCatalogRepository\.detail/);
});
