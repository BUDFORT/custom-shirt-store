import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("product workspace page summarizes the current product from real data", async () => {
  const source = await read("app/admin/catalog/[productId]/page.tsx");
  assert.match(source, /Overview/);
  assert.match(source, /Variants/);
  assert.match(source, /Images/);
  assert.match(source, /Production/);
  assert.match(source, /Customization/);
  assert.match(source, /Inventory/);
  assert.match(source, /Edit Product/);
  assert.match(source, /Add Variant/);
  assert.match(source, /Manage Images/);
  assert.match(source, /Manage Production Methods/);
  assert.match(source, /Manage Customization/);
  assert.match(source, /View Inventory/);
});

test("product workspace page keeps contextual links on the current product and variant", async () => {
  const source = await read("app/admin/catalog/[productId]/page.tsx");
  assert.match(source, /`\/admin\/catalog\/\$\{product\.id\}\/variants\/new`/);
  assert.match(source, /`\/admin\/catalog\/\$\{product\.id\}\/images`/);
  assert.match(source, /`\/admin\/catalog\/\$\{product\.id\}\/production-methods`/);
  assert.match(source, /`\/admin\/customization\/assignments\?productId=\$\{product\.id\}`/);
  assert.match(source, /`\/admin\/inventory\/\$\{v\.id\}`/);
});

test("product workspace keeps empty states truthful and route-backed", async () => {
  const source = await read("app/admin/catalog/[productId]/page.tsx");
  assert.match(source, /No variants yet\./);
  assert.match(source, /No product images yet\./);
  assert.match(source, /No production methods assigned\./);
  assert.match(source, /No customization template assigned\./);
  assert.match(source, /No inventory-linked variants yet\./);
});

test("product workspace nav only reflects real current destinations", async () => {
  const source = await read("components/admin/AdminWorkspaceNav.tsx");
  assert.match(source, /Overview/);
  assert.match(source, /Images/);
  assert.match(source, /Production Methods/);
  assert.match(source, /Customization/);
  assert.doesNotMatch(source, /Production Jobs|Proofing|Quotes|Finance|Reports|Automation/);
});

test("workspace helper classes are styled centrally", async () => {
  const source = await read("app/globals.css");
  assert.match(source, /admin-section-heading/);
  assert.match(source, /admin-inline-actions/);
  assert.match(source, /admin-empty-state/);
  assert.match(source, /admin-product-summary-media/);
  assert.match(source, /admin-product-summary-thumb/);
});
