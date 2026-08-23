import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initializeVariantInventory } from "../lib/inventory/initialization.ts";
import type { AdminPrincipal } from "../lib/admin/auth/types.ts";

const principal: AdminPrincipal = { subject: "operator", role: "ADMIN", sessionId: "session", expiresAt: new Date(Date.now() + 60_000).toISOString(), csrfToken: "csrf" };

test("inventory initialization route is present", async () => {
  const source = await readFile(new URL("../app/api/admin/inventory/[variantId]/initialize/route.ts", import.meta.url), "utf8");
  assert.match(source, /INVENTORY_INITIALIZE/);
  assert.match(source, /initializeVariantInventory/);
  const command = await readFile(new URL("../lib/inventory/initialization.ts", import.meta.url), "utf8");
  assert.match(command, /inventory\.initialized/);
});

test("initializeVariantInventory creates inventory and initial balance", async () => {
  const auditCalls: unknown[] = [];
  const createCalls: unknown[] = [];
  const tx = {
    productVariant: {
      findUnique: async () => ({
        id: "var_1",
        sku: "MYLAR-5X8",
        productId: "prod_1",
        inventory: null,
      }),
    },
    inventory: {
      create: async (args: unknown) => {
        createCalls.push(args);
        return { productVariantId: "var_1", quantity: 100, lowStockThreshold: 20 };
      },
    },
    inventoryTransaction: {
      create: async (args: unknown) => {
        createCalls.push(args);
        return { id: "txn_1" };
      },
    },
    auditEvent: {
      create: async (args: unknown) => {
        auditCalls.push(args);
        return args;
      },
    },
  };
  const database = {
    $transaction: async <T>(fn: (inner: typeof tx) => Promise<T>) => fn(tx),
  };

  const inventory = await initializeVariantInventory(database as unknown as Parameters<typeof initializeVariantInventory>[0], principal, {
    variantId: "var_1",
    initialQuantity: 100,
    lowStockThreshold: 20,
    reason: "Initial stock",
  });
  assert.equal(inventory.quantity, 100);
  assert.equal(inventory.lowStockThreshold, 20);
  assert.equal(auditCalls.length, 1);
  assert.equal(createCalls.length, 2);
});

test("initializeVariantInventory allows zero and rejects duplicates", async () => {
  const tx = {
    productVariant: {
      findUnique: async () => ({
        id: "var_2",
        sku: "MYLAR-0X0",
        productId: "prod_1",
        inventory: null,
      }),
    },
    inventory: {
      create: async () => ({ productVariantId: "var_2", quantity: 0, lowStockThreshold: 0 }),
    },
    inventoryTransaction: {
      create: async () => ({ id: "txn_2" }),
    },
    auditEvent: {
      create: async () => ({}),
    },
  };
  const database = {
    $transaction: async <T>(fn: (inner: typeof tx) => Promise<T>) => fn(tx),
  };
  const inventory = await initializeVariantInventory(database as unknown as Parameters<typeof initializeVariantInventory>[0], principal, {
    variantId: "var_2",
    initialQuantity: 0,
    lowStockThreshold: 0,
  });
  assert.equal(inventory.quantity, 0);
  assert.equal(inventory.lowStockThreshold, 0);

  const duplicateTx = {
    productVariant: {
      findUnique: async () => ({
        id: "var_2",
        sku: "MYLAR-0X0",
        productId: "prod_1",
        inventory: { productVariantId: "var_2" },
      }),
    },
    inventory: {
      create: async () => ({ productVariantId: "var_2", quantity: 0, lowStockThreshold: 0 }),
    },
    inventoryTransaction: {
      create: async () => ({ id: "txn_3" }),
    },
    auditEvent: {
      create: async () => ({}),
    },
  };
  const duplicateDatabase = {
    $transaction: async <T>(fn: (inner: typeof duplicateTx) => Promise<T>) => fn(duplicateTx),
  };
  await assert.rejects(() => initializeVariantInventory(duplicateDatabase as unknown as Parameters<typeof initializeVariantInventory>[0], principal, {
    variantId: "var_2",
    initialQuantity: 1,
    lowStockThreshold: 0,
  }), /already been initialized/i);
});
