import test from "node:test";
import assert from "node:assert/strict";
import { recordInventoryMovement } from "../lib/inventory/movements.ts";

const principal = { subject: "operator", role: "ADMIN", sessionId: "session", expiresAt: new Date(Date.now() + 60_000).toISOString(), csrfToken: "csrf" } as const;

test("damage records a negative delta and updates balance atomically", async () => {
  const inventoryUpdateCalls: unknown[] = [];
  const transactionCalls: unknown[] = [];
  const tx = {
    inventoryTransaction: {
      findUnique: async () => null,
      create: async (args: unknown) => {
        transactionCalls.push(args);
        return { id: "txn_damage_1" };
      },
    },
    inventory: {
      findUnique: async () => ({ quantity: 100 }),
      update: async (args: unknown) => {
        inventoryUpdateCalls.push(args);
        return { quantity: 95 };
      },
    },
    auditEvent: {
      create: async (args: unknown) => args,
    },
    domainEvent: {
      create: async (args: unknown) => args,
    },
  };
  const database = {
    $transaction: async <T>(fn: (inner: typeof tx) => Promise<T>) => fn(tx),
  };

  const result = await recordInventoryMovement(database as never, principal, {
    variantId: "variant_1",
    quantity: 5,
    sourceId: "damage-1",
    reason: "Damaged during picking",
    type: "DAMAGE",
  });

  assert.equal(result.quantity, 95);
  assert.equal(inventoryUpdateCalls.length, 1);
  assert.equal(transactionCalls.length, 1);
  const entry = transactionCalls[0] as { data: { type: string; quantityDelta: number; balanceAfter: number } };
  assert.equal(entry.data.type, "DAMAGE");
  assert.equal(entry.data.quantityDelta, -5);
  assert.equal(entry.data.balanceAfter, 95);
});

test("damage is blocked when it would make inventory negative", async () => {
  const tx = {
    inventoryTransaction: {
      findUnique: async () => null,
      create: async () => ({ id: "txn_damage_2" }),
    },
    inventory: {
      findUnique: async () => ({ quantity: 3 }),
      update: async () => ({ quantity: 0 }),
    },
    auditEvent: {
      create: async () => ({}),
    },
    domainEvent: {
      create: async () => ({}),
    },
  };
  const database = {
    $transaction: async <T>(fn: (inner: typeof tx) => Promise<T>) => fn(tx),
  };

  await assert.rejects(() => recordInventoryMovement(database as never, principal, {
    variantId: "variant_2",
    quantity: 5,
    sourceId: "damage-2",
    reason: "Too much damage",
    type: "DAMAGE",
  }), /Damage would make inventory negative\./);
});
