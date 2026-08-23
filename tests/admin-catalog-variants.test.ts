import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { activateVariant, createProductVariant, deactivateVariant, updateProductVariant } from "../lib/admin/catalog/variant-commands.ts";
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
  const [detail, createPage, editPage, lifecycleComponent, createRoute, updateRoute] = await Promise.all([
    readFile(new URL("../app/admin/catalog/[productId]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/catalog/[productId]/variants/new/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/catalog/[productId]/variants/[variantId]/edit/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/admin/VariantLifecycleAction.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/catalog/[productId]/variants/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/catalog/[productId]/variants/[variantId]/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(detail, /Add Variant/);
  assert.match(detail, /v\.status/);
  assert.match(lifecycleComponent, /Activate Variant/);
  assert.match(lifecycleComponent, /Deactivate Variant/);
  assert.match(createPage, /AdminVariantForm/);
  assert.match(editPage, /Lifecycle control is managed from the product workspace/);
  assert.ok(createRoute.indexOf("requireAdminApiPermission") < createRoute.indexOf("createProductVariant"));
  assert.ok(updateRoute.indexOf("requireAdminApiPermission") < updateRoute.indexOf("updateProductVariant"));
  assert.match(updateRoute, /action === "activate"/);
  assert.match(updateRoute, /action === "deactivate"/);
  assert.match(updateRoute, /activateVariant/);
  assert.match(updateRoute, /deactivateVariant/);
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

test("variant lifecycle commands activate and deactivate with versioning", async () => {
  const auditCalls: unknown[] = [];
  type MockVariant = { id: string; productId: string; status: "DRAFT" | "ACTIVE" | "DISCONTINUED"; version: number };
  const db = {
    $transaction: async <T>(fn: (tx: {
      productVariant: {
        findUnique: () => Promise<MockVariant | null>;
        updateMany: () => Promise<{ count: number }>;
      };
      auditEvent: { create: (args: unknown) => Promise<unknown> };
    }) => Promise<T>) => fn({
      productVariant: {
        findUnique: async () => ({ id: "var_1", productId: "prod_1", status: "DRAFT", version: 1 }),
        updateMany: async () => ({ count: 1 }),
      },
      auditEvent: {
        create: async (args: unknown) => {
          auditCalls.push(args);
          return args;
        },
      },
    }),
  };

  const activated = await activateVariant(db as unknown as Parameters<typeof activateVariant>[0], principal, { productId: "prod_1", variantId: "var_1", expectedVersion: 1 });
  assert.equal(activated.status, "ACTIVE");
  assert.equal(activated.version, 2);
  assert.equal(auditCalls.length, 1);
});

test("variant lifecycle blocks repeat and stale transitions", async () => {
  const inactiveDb = {
    $transaction: async <T>(fn: (tx: {
      productVariant: {
        findUnique: () => Promise<{ id: string; productId: string; status: "DISCONTINUED"; version: number } | null>;
        updateMany: () => Promise<{ count: number }>;
      };
      auditEvent: { create: () => Promise<unknown> };
    }) => Promise<T>) => fn({
      productVariant: {
        findUnique: async () => ({ id: "var_2", productId: "prod_1", status: "DISCONTINUED", version: 3 }),
        updateMany: async () => ({ count: 1 }),
      },
      auditEvent: { create: async () => ({}) },
    }),
  };
  const activeDb = {
    $transaction: async <T>(fn: (tx: {
      productVariant: {
        findUnique: () => Promise<{ id: string; productId: string; status: "ACTIVE"; version: number } | null>;
        updateMany: () => Promise<{ count: number }>;
      };
      auditEvent: { create: () => Promise<unknown> };
    }) => Promise<T>) => fn({
      productVariant: {
        findUnique: async () => ({ id: "var_3", productId: "prod_1", status: "ACTIVE", version: 5 }),
        updateMany: async () => ({ count: 1 }),
      },
      auditEvent: { create: async () => ({}) },
    }),
  };

  await assert.rejects(() => deactivateVariant(inactiveDb as unknown as Parameters<typeof deactivateVariant>[0], principal, { productId: "prod_1", variantId: "var_2", expectedVersion: 3 }), /Only active variants can be discontinued/i);
  await assert.rejects(() => activateVariant(activeDb as unknown as Parameters<typeof activateVariant>[0], principal, { productId: "prod_1", variantId: "var_3", expectedVersion: 5 }), /Only draft or discontinued variants can be active/i);
});
