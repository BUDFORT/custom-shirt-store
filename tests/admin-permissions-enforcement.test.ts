import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("dashboard, catalog, customization, orders, inventory, and purchasing routes gate before repository access", async () => {
  const checks: Array<[string, string]> = [
    ["app/admin/page.tsx", "adminDashboardRepository.summary"],
    ["app/admin/catalog/page.tsx", "adminCatalogRepository.list"],
    ["app/admin/catalog/[productId]/page.tsx", "adminCatalogRepository.detail"],
    ["app/admin/customization/templates/page.tsx", "adminCustomizationTemplateRepository.list"],
    ["app/admin/customization/templates/[templateId]/page.tsx", "adminCustomizationTemplateRepository.detail"],
    ["app/admin/customization/assignments/page.tsx", "listTemplateAssignmentAudit"],
    ["app/admin/orders/page.tsx", "adminOrdersRepository.list"],
    ["app/admin/orders/[orderId]/page.tsx", "adminOrdersRepository.detail"],
    ["app/admin/inventory/page.tsx", "adminInventoryRepository.list"],
    ["app/admin/inventory/[variantId]/page.tsx", "adminInventoryRepository.detail"],
    ["app/admin/inventory/movements/page.tsx", "listInventoryMovements"],
    ["app/admin/inventory/reconciliation/page.tsx", "listInventoryReconciliation"],
    ["app/admin/inventory/low-stock/page.tsx", "listLowStock"],
    ["app/admin/purchasing/receipts/page.tsx", "purchasingReceiptRepository.list"],
    ["app/admin/purchasing/receipts/[receiptId]/page.tsx", "purchasingReceiptRepository.detail"],
  ];

  for (const [file, call] of checks) {
    const source = await read(file);
    assert.ok(source.indexOf("await requireAdmin()") < source.lastIndexOf(call), `${file} must authorize before ${call}`);
  }
});

test("inventory and purchasing mutations enforce permissions before mutation helpers", async () => {
  const checks: Array<[string, string]> = [
    ["app/api/admin/inventory/[variantId]/adjust/route.ts", "adjustInventory"],
    ["app/api/admin/inventory/[variantId]/receive/route.ts", "receiveInventory"],
    ["app/api/admin/inventory/[variantId]/return/route.ts", "recordInventoryMovement"],
    ["app/api/admin/purchasing/receipts/route.ts", "createPurchaseReceipt"],
    ["app/api/admin/orders/by-number/[orderNumber]/fulfillment/route.ts", "adminOrdersService.transition"],
  ];

  for (const [file, call] of checks) {
    const source = await read(file);
    assert.ok(source.indexOf("requireAdminApiPermission") < source.indexOf(call), `${file} must authorize before ${call}`);
  }
});

test("artifact download is permission-gated and storage remains server-side", async () => {
  const source = await read("app/api/admin/orders/[orderId]/items/[orderItemId]/artifacts/[artifactId]/route.ts");
  assert.ok(source.indexOf("requireAdminApiPermission") < source.indexOf("designAssetStorage().read"));
  assert.match(source, /ORDERS_ARTIFACTS_READ/);
  assert.doesNotMatch(source, /storageKey.*client|uploadedAsset/);
});
