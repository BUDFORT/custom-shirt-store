import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

test("ux3 hierarchy pages use shared breadcrumbs and page headers", () => {
  const files = [
    "app/admin/catalog/[productId]/images/page.tsx",
    "app/admin/catalog/[productId]/variants/[variantId]/edit/page.tsx",
    "app/admin/customization/templates/[templateId]/page.tsx",
    "app/admin/production-methods/[methodId]/edit/page.tsx",
    "app/admin/orders/[orderId]/page.tsx",
    "app/admin/inventory/[variantId]/page.tsx",
    "app/admin/purchasing/receipts/[receiptId]/page.tsx",
  ];
  for (const file of files) {
    const source = read(file);
    assert.match(source, /AdminBreadcrumbs/);
    assert.match(source, /AdminPageHeader/);
    assert.doesNotMatch(source, /router\.back\(\)/);
  }
});

test("ux3 hierarchy parent links are deterministic and operator-facing", () => {
  const checks = [
    ["app/admin/catalog/[productId]/images/page.tsx", /\/admin\/catalog\/\$\{product\.id\}/],
    ["app/admin/catalog/[productId]/variants/[variantId]/edit/page.tsx", /Edit Variant/],
    ["app/admin/customization/templates/[templateId]/page.tsx", /\/admin\/customization\/templates/],
    ["app/admin/production-methods/[methodId]/edit/page.tsx", /\/admin\/production-methods\/\$\{method\.id\}/],
    ["app/admin/orders/[orderId]/page.tsx", /href: "\/admin\/orders"[\s\S]*label: order\.orderNumber/],
    ["app/admin/inventory/[variantId]/page.tsx", /href: "\/admin\/inventory"[\s\S]*label: item\.sku/],
    ["app/admin/purchasing/receipts/[receiptId]/page.tsx", /AdminBreadcrumbs[\s\S]*\/admin\/purchasing\/receipts[\s\S]*receipt\.receiptNumber/],
  ] as const;
  for (const [file, pattern] of checks) {
    assert.match(read(file), pattern);
  }
});

test("ux3 list pages expose clear top-level hierarchy titles", () => {
  const pages = [
    ["app/admin/catalog/page.tsx", /title="Catalog"/],
    ["app/admin/orders/page.tsx", /title="Orders"/],
    ["app/admin/inventory/page.tsx", /title="Inventory"/],
    ["app/admin/production-methods/page.tsx", /title="Production Methods"/],
    ["app/admin/customization/templates/page.tsx", /title="Templates"/],
    ["app/admin/purchasing/receipts/page.tsx", /title="Receipts"/],
  ] as const;
  for (const [file, pattern] of pages) {
    assert.match(read(file), pattern);
  }
});
