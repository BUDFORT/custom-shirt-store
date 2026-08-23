import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Prisma } from "../lib/generated/prisma/client.ts";
import { createDraftProduct } from "../lib/admin/catalog/commands.ts";
import type { AdminPrincipal } from "../lib/admin/auth/types.ts";

const principal: AdminPrincipal = { subject: "operator", role: "ADMIN", sessionId: "session", expiresAt: new Date(Date.now() + 60_000).toISOString(), csrfToken: "csrf" };

test("catalog create route requires permission before mutation and exposes only draft creation controls", async () => {
  const [page, route, form] = await Promise.all([
    readFile(new URL("../app/admin/catalog/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/catalog/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../components/admin/AdminCatalogCreateForm.tsx", import.meta.url), "utf8"),
  ]);
  assert.ok(page.indexOf("requireAdminPermission(principal,ADMIN_PERMISSIONS.CATALOG_READ)") < page.indexOf("/admin/catalog/new"));
  assert.ok(route.indexOf("requireAdminApiPermission") < route.indexOf("createDraftProduct"));
  assert.match(form, /Save Draft/);
  assert.match(form, /The product will always be created as DRAFT/);
  assert.doesNotMatch(form, /Add Variant|Archive|Restore|Activate|Publish/);
});

test("createDraftProduct creates a draft product, version 1, and a single audit event", async () => {
  const category = { id: "cat_1", name: "Packaging", slug: "packaging", status: "ACTIVE" };
  const createCalls: unknown[] = [];
  const auditCalls: unknown[] = [];
  const db = {
    category: {
      findUnique: async () => category,
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
      product: {
        create: async (args: unknown) => {
          createCalls.push(args);
          return { id: "prod_1", slug: "custom-mylar-bags", name: "Custom Mylar Bags", version: 1, status: "DRAFT", categoryId: category.id, productFamily: "PRINTED_PACKAGING" };
        },
      },
      auditEvent: {
        create: async (args: unknown) => {
          auditCalls.push(args);
          return args;
        },
      },
    }),
  } as unknown as Parameters<typeof createDraftProduct>[0];

  const result = await createDraftProduct(db, principal, {
    name: " Custom Mylar Bags ",
    handle: "Custom Mylar Bags",
    categoryId: category.id,
    productFamily: "PRINTED_PACKAGING",
    description: "",
    customizationEligible: false,
    shippingClass: "UNSUPPORTED",
    taxClass: "PRINTED_PACKAGING",
  });

  assert.equal(result.id, "prod_1");
  assert.equal(result.status, "DRAFT");
  assert.equal(result.version, 1);
  assert.equal(result.categoryId, category.id);
  assert.equal(result.productFamily, "PRINTED_PACKAGING");
  assert.equal(createCalls.length, 1);
  const createArgs = createCalls[0] as { data: { version: number; status: string; slug: string; details: string[]; fit: string; art: string; accent: string } };
  assert.equal(createArgs.data.version, 1);
  assert.equal(createArgs.data.status, "DRAFT");
  assert.equal(createArgs.data.slug, "custom-mylar-bags");
  assert.deepEqual(createArgs.data.details, []);
  assert.equal(createArgs.data.fit, "");
  assert.equal(createArgs.data.art, "");
  assert.equal(createArgs.data.accent, "");
  assert.equal(auditCalls.length, 1);
  const audit = auditCalls[0] as { data: { action: string; metadata: Record<string, unknown> } };
  assert.equal(audit.data.action, "catalog.product_created");
  assert.equal(audit.data.metadata.productId, "prod_1");
  assert.equal(audit.data.metadata.status, "DRAFT");
});

test("createDraftProduct rejects invalid handles, categories, families, and duplicate handles safely", async () => {
  const baseDb = {
    category: {
      findUnique: async () => ({ id: "cat_1", status: "ACTIVE" }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
      product: { create: async () => ({ id: "prod_1" }) },
      auditEvent: { create: async () => ({}) },
    }),
  } as unknown as Parameters<typeof createDraftProduct>[0];

  await assert.rejects(() => createDraftProduct(baseDb, principal, {
    name: "Draft",
    handle: "!!!",
    categoryId: "cat_1",
    productFamily: "APPAREL",
  }), /handle/);

  const missingCategoryDb = {
    category: { findUnique: async () => null },
    $transaction: baseDb.$transaction,
  } as unknown as Parameters<typeof createDraftProduct>[0];

  await assert.rejects(() => createDraftProduct(missingCategoryDb, principal, {
    name: "Draft",
    handle: "draft",
    categoryId: "missing",
    productFamily: "APPAREL",
  }), /category/);

  await assert.rejects(() => createDraftProduct(baseDb, principal, {
    name: "Draft",
    handle: "draft",
    categoryId: "cat_1",
    productFamily: "NOT_A_FAMILY" as never,
  }), /product could not be created|family/);

  const duplicateDb = {
    category: {
      findUnique: async () => ({ id: "cat_1", status: "ACTIVE" }),
    },
    $transaction: async <T>(fn: (tx: { product: { create: (args: unknown) => Promise<unknown> }; auditEvent: { create: (args: unknown) => Promise<unknown> } }) => Promise<T>) => fn({
      product: {
        create: async () => {
          throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" } as never);
        },
      },
      auditEvent: { create: async () => ({}) },
    }),
  } as unknown as Parameters<typeof createDraftProduct>[0];

  await assert.rejects(() => createDraftProduct(duplicateDb, principal, {
    name: "Draft",
    handle: "draft",
    categoryId: "cat_1",
    productFamily: "APPAREL",
  }), /already exists/);
});
