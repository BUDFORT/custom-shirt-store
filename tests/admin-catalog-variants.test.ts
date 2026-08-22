import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createProductVariant, updateProductVariant } from "../lib/admin/catalog/variant-commands.ts";
import type { AdminPrincipal } from "../lib/admin/auth/types.ts";

const principal: AdminPrincipal = { subject: "operator", role: "ADMIN", sessionId: "session", expiresAt: new Date(Date.now() + 60_000).toISOString(), csrfToken: "csrf" };

type VariantTx = Readonly<{
  productVariant: Readonly<{
    create?: (args: unknown) => Promise<{ id: string; productId: string; sku: string; color: string; size: string; priceCents: number; version: number }>;
    findUnique?: () => Promise<{ id: string; productId: string; sku: string; version: number; color: string; size: string; priceCents: number } | null>;
    updateMany?: (args: unknown) => Promise<{ count: number }>;
  }>;
  product: Readonly<{ findUnique: () => Promise<{ id: string } | null> }>;
  inventoryTransaction: Readonly<{ count: () => Promise<number> }>;
  purchaseReceiptLine: Readonly<{ count: () => Promise<number> }>;
  orderItem: Readonly<{ count: () => Promise<number> }>;
  auditEvent: Readonly<{ create: (args: unknown) => Promise<unknown> }>;
}>;

type VariantDb = Readonly<{
  product: Readonly<{ findUnique: (args: unknown) => Promise<{ id: string } | null> }>;
  productVariant: Readonly<{
    create?: (args: unknown) => Promise<{ id: string; productId: string; sku: string; color: string; size: string; priceCents: number; version: number }>;
    findUnique?: (args: unknown) => Promise<{ id: string; productId: string; sku: string; version: number; color: string; size: string; priceCents: number } | null>;
    updateMany?: (args: unknown) => Promise<{ count: number }>;
  }>;
  inventoryTransaction: Readonly<{ count: (args: unknown) => Promise<number> }>;
  purchaseReceiptLine: Readonly<{ count: (args: unknown) => Promise<number> }>;
  orderItem: Readonly<{ count: (args: unknown) => Promise<number> }>;
  $transaction: <T>(fn: (tx: VariantTx) => Promise<T>) => Promise<T>;
}>;

test("variant routes and controls are present", async () => {
  const [detail, createPage, editPage, createRoute, updateRoute] = await Promise.all([
    readFile(new URL("../app/admin/catalog/[productId]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/catalog/[productId]/variants/new/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/catalog/[productId]/variants/[variantId]/edit/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/catalog/[productId]/variants/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/catalog/[productId]/variants/[variantId]/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(detail, /Add Variant/);
  assert.match(detail, /Edit Variant/);
  assert.match(createPage, /AdminVariantForm/);
  assert.match(editPage, /AdminVariantForm/);
  assert.ok(createRoute.indexOf("requireAdminApiPermission") < createRoute.indexOf("createProductVariant"));
  assert.ok(updateRoute.indexOf("requireAdminApiPermission") < updateRoute.indexOf("updateProductVariant"));
});

test("createProductVariant creates version 1 without inventory", async () => {
  const createCalls: unknown[] = [];
  const auditCalls: unknown[] = [];
  const db: VariantDb = {
    product: { findUnique: async () => ({ id: "prod_1" }) },
    productVariant: { create: async (args: unknown) => { createCalls.push(args); return { id: "var_1", productId: "prod_1", sku: "MYLAR-4X5", color: "Clear", size: "4x5", priceCents: 1299, version: 1 }; } },
    inventoryTransaction: { count: async () => 0 },
    purchaseReceiptLine: { count: async () => 0 },
    orderItem: { count: async () => 0 },
    $transaction: async <T>(fn: (tx: VariantTx) => Promise<T>) => fn({
      productVariant: { create: async (args: unknown) => { createCalls.push(args); return { id: "var_1", productId: "prod_1", sku: "MYLAR-4X5", color: "Clear", size: "4x5", priceCents: 1299, version: 1 }; } },
      product: { findUnique: async () => ({ id: "prod_1" }) },
      inventoryTransaction: { count: async () => 0 },
      purchaseReceiptLine: { count: async () => 0 },
      orderItem: { count: async () => 0 },
      auditEvent: { create: async (args: unknown) => { auditCalls.push(args); return args; } },
    }),
  };

  const result = await createProductVariant(db as unknown as Parameters<typeof createProductVariant>[0], principal, { productId: "prod_1", sku: "MYLAR-4X5", color: "Clear", size: "4x5", priceCents: 1299 });
  assert.equal(result.version, 1);
  assert.equal(result.sku, "MYLAR-4X5");
  assert.equal(createCalls.length, 1);
  assert.equal(auditCalls.length, 1);
});

test("updateProductVariant enforces versioning and SKU lock", async () => {
  const auditCalls: unknown[] = [];
  const db: VariantDb = {
    product: { findUnique: async () => ({ id: "prod_1" }) },
    productVariant: {
      findUnique: async () => ({ id: "var_1", productId: "prod_1", sku: "MYLAR-4X5", version: 1, color: "Clear", size: "4x5", priceCents: 1299 }),
      updateMany: async () => ({ count: 1 }),
    },
    inventoryTransaction: { count: async () => 0 },
    purchaseReceiptLine: { count: async () => 0 },
    orderItem: { count: async () => 0 },
    $transaction: async <T>(fn: (tx: VariantTx) => Promise<T>) => fn({
      productVariant: {
        findUnique: async () => ({ id: "var_1", productId: "prod_1", sku: "MYLAR-4X5", version: 1, color: "Clear", size: "4x5", priceCents: 1299 }),
        updateMany: async () => ({ count: 1 }),
      },
      product: { findUnique: async () => ({ id: "prod_1" }) },
      inventoryTransaction: { count: async () => 0 },
      purchaseReceiptLine: { count: async () => 0 },
      orderItem: { count: async () => 0 },
      auditEvent: { create: async (args: unknown) => { auditCalls.push(args); return args; } },
    }),
  };

  const updated = await updateProductVariant(db as unknown as Parameters<typeof updateProductVariant>[0], principal, { productId: "prod_1", variantId: "var_1", expectedVersion: 1, sku: "MYLAR-4X5", color: "Translucent", size: "4x5", priceCents: 1399 });
  assert.equal(updated.version, 2);
  assert.equal(auditCalls.length, 1);
});

test("variant ownership mismatch fails safely", async () => {
  const db: VariantDb = {
    product: { findUnique: async () => ({ id: "prod_1" }) },
    productVariant: {
      findUnique: async () => ({ id: "var_1", productId: "prod_1", sku: "MYLAR-4X5", version: 1, color: "Clear", size: "4x5", priceCents: 1299 }),
      updateMany: async () => ({ count: 1 }),
    },
    inventoryTransaction: { count: async () => 0 },
    purchaseReceiptLine: { count: async () => 0 },
    orderItem: { count: async () => 0 },
    $transaction: async <T>(fn: (tx: VariantTx) => Promise<T>) => fn({
      productVariant: {
        findUnique: async () => ({ id: "var_1", productId: "prod_1", sku: "MYLAR-4X5", version: 1, color: "Clear", size: "4x5", priceCents: 1299 }),
        updateMany: async () => ({ count: 1 }),
      },
      product: { findUnique: async () => ({ id: "prod_1" }) },
      inventoryTransaction: { count: async () => 0 },
      purchaseReceiptLine: { count: async () => 0 },
      orderItem: { count: async () => 0 },
      auditEvent: { create: async () => ({}) },
    }),
  };

  await assert.rejects(() => updateProductVariant(db as unknown as Parameters<typeof updateProductVariant>[0], principal, { productId: "prod_2", variantId: "var_1", expectedVersion: 1, sku: "MYLAR-4X5", color: "Clear", size: "4x5", priceCents: 1399 }), /not be found/);
});
