import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { activateProduct, archiveProduct, getProductActivationReadiness, restoreProductToDraft } from "../lib/admin/catalog/commands.ts";
import type { AdminPrincipal } from "../lib/admin/auth/types.ts";

const principal: AdminPrincipal = { subject: "operator", role: "ADMIN", sessionId: "session", expiresAt: new Date(Date.now() + 60_000).toISOString(), csrfToken: "csrf" };

test("product lifecycle route supports activation without changing the route surface", async () => {
  const source = await readFile(new URL("../app/api/admin/catalog/[productId]/route.ts", import.meta.url), "utf8");
  assert.match(source, /action === "activate"/);
  assert.match(source, /action === "archive"/);
  assert.match(source, /action === "restore"/);
  assert.match(source, /activateProduct/);
  assert.match(source, /archiveProduct/);
  assert.match(source, /restoreProductToDraft/);
  assert.match(source, /export async function POST/);
});

test("activation readiness reports truthful blockers from existing product data", async () => {
  const database = {
    product: {
      findUnique: async () => ({
        id: "prod_1",
        status: "DRAFT",
        customizationEligible: true,
        defaultCustomizationTemplateId: null,
        _count: { variants: 0, images: 0, productionMethods: 0 },
        variants: [],
      }),
    },
  };

  const readiness = await getProductActivationReadiness(database as unknown as Parameters<typeof getProductActivationReadiness>[0], "prod_1");
  assert.ok(readiness);
  assert.equal(readiness?.ready, false);
  assert.match(readiness?.blockers.join(" ") ?? "", /variant|image|production|template/i);
});

test("activation readiness counts only active variants for template coverage", async () => {
  const database = {
    product: {
      findUnique: async () => ({
        id: "prod_2",
        status: "DRAFT",
        customizationEligible: true,
        defaultCustomizationTemplateId: null,
        _count: { variants: 2, images: 1, productionMethods: 1 },
        variants: [
          { status: "ACTIVE", customizationTemplateId: "tmpl_1" },
          { status: "DISCONTINUED", customizationTemplateId: null },
        ],
      }),
    },
  };

  const readiness = await getProductActivationReadiness(database as unknown as Parameters<typeof getProductActivationReadiness>[0], "prod_2");
  assert.ok(readiness);
  assert.equal(readiness?.ready, true);
});

test("active variant missing template still blocks readiness for customizable products", async () => {
  const database = {
    product: {
      findUnique: async () => ({
        id: "prod_3",
        status: "DRAFT",
        customizationEligible: true,
        defaultCustomizationTemplateId: null,
        _count: { variants: 1, images: 1, productionMethods: 1 },
        variants: [{ status: "ACTIVE", customizationTemplateId: null }],
      }),
    },
  };

  const readiness = await getProductActivationReadiness(database as unknown as Parameters<typeof getProductActivationReadiness>[0], "prod_3");
  assert.ok(readiness);
  assert.equal(readiness?.ready, false);
  assert.match(readiness?.blockers.join(" ") ?? "", /customization template/i);
});

test("activation succeeds only for ready draft products", async () => {
  const auditCalls: unknown[] = [];
  type MockCurrentProduct = {
    id: string;
    status: "DRAFT";
    version: number;
    customizationEligible: boolean;
    defaultCustomizationTemplateId: string | null;
    _count: { variants: number; images: number; productionMethods: number };
    variants: ReadonlyArray<{ status: "ACTIVE" | "DRAFT" | "ARCHIVED" }>;
  };
  type MockTx = {
    product: {
      findUnique: () => Promise<MockCurrentProduct | null>;
      updateMany: () => Promise<{ count: number }>;
    };
    auditEvent: {
      create: (args: unknown) => Promise<unknown>;
    };
  };
  const tx: MockTx = {
    product: {
      findUnique: async () => ({
        id: "prod_1",
        status: "DRAFT",
        version: 1,
        customizationEligible: true,
        defaultCustomizationTemplateId: "tmpl_1",
        _count: { variants: 1, images: 1, productionMethods: 1 },
        variants: [{ status: "ACTIVE" }],
      }),
      updateMany: async () => ({ count: 1 }),
    },
    auditEvent: {
      create: async (args: unknown) => {
        auditCalls.push(args);
        return args;
      },
    },
  };
  const database = {
    $transaction: async <T>(fn: (tx: MockTx) => Promise<T>) => fn(tx),
  };

  const activated = await activateProduct(database as unknown as Parameters<typeof activateProduct>[0], principal, { productId: "prod_1", expectedVersion: 1 });
  assert.equal(activated.status, "ACTIVE");
  assert.equal(activated.version, 2);
  assert.equal(auditCalls.length, 1);
});

test("archive and restore enforce their locked transitions", async () => {
  const activeAudit: unknown[] = [];
  const archivedAudit: unknown[] = [];
  const activeDatabase = {
    $transaction: async <T>(fn: (tx: {
      product: { findUnique: () => Promise<{ id: string; status: "ACTIVE"; version: number } | null>; updateMany: () => Promise<{ count: number }> };
      auditEvent: { create: (args: unknown) => Promise<unknown> };
    }) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_2", status: "ACTIVE", version: 7 }),
        updateMany: async () => ({ count: 1 }),
      },
      auditEvent: {
        create: async (args: unknown) => {
          activeAudit.push(args);
          return args;
        },
      },
    }),
  };
  const archivedDatabase = {
    $transaction: async <T>(fn: (tx: {
      product: { findUnique: () => Promise<{ id: string; status: "ARCHIVED"; version: number } | null>; updateMany: () => Promise<{ count: number }> };
      auditEvent: { create: (args: unknown) => Promise<unknown> };
    }) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_3", status: "ARCHIVED", version: 11 }),
        updateMany: async () => ({ count: 1 }),
      },
      auditEvent: {
        create: async (args: unknown) => {
          archivedAudit.push(args);
          return args;
        },
      },
    }),
  };

  const archived = await archiveProduct(activeDatabase as unknown as Parameters<typeof archiveProduct>[0], principal, { productId: "prod_2", expectedVersion: 7 });
  const restored = await restoreProductToDraft(archivedDatabase as unknown as Parameters<typeof restoreProductToDraft>[0], principal, { productId: "prod_3", expectedVersion: 11 });

  assert.equal(archived.status, "ARCHIVED");
  assert.equal(archived.version, 8);
  assert.equal(restored.status, "DRAFT");
  assert.equal(restored.version, 12);
  assert.equal(activeAudit.length, 1);
  assert.equal(archivedAudit.length, 1);
});

test("invalid lifecycle transitions are blocked without mutation", async () => {
  const database = {
    $transaction: async <T>(fn: (tx: {
      product: { findUnique: () => Promise<{ id: string; status: "DRAFT" | "ACTIVE" | "ARCHIVED"; version: number } | null>; updateMany: () => Promise<{ count: number }> };
      auditEvent: { create: () => Promise<unknown> };
    }) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_4", status: "DRAFT", version: 1 }),
        updateMany: async () => ({ count: 0 }),
      },
      auditEvent: { create: async () => ({}) },
    }),
  };
  await assert.rejects(() => archiveProduct(database as unknown as Parameters<typeof archiveProduct>[0], principal, { productId: "prod_4", expectedVersion: 1 }), /only draft products can be archived|Only active products can be archived/i);
});
