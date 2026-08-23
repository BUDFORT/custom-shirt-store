import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Prisma } from "../lib/generated/prisma/client.ts";
import { updateProductBasics } from "../lib/admin/catalog/commands.ts";
import type { AdminPrincipal } from "../lib/admin/auth/types.ts";

const principal: AdminPrincipal = { subject: "operator", role: "ADMIN", sessionId: "session", expiresAt: new Date(Date.now() + 60_000).toISOString(), csrfToken: "csrf" };

type ProductRecord = Readonly<{
  id: string;
  slug: string;
  version: number;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  categoryId: string;
  name: string;
  description: string;
  customizationEligible: boolean;
  shippingClass: "APPAREL" | "UNSUPPORTED";
  taxClass: "APPAREL" | "PRINTED_STICKER" | "PRINTED_PACKAGING" | "DTF_TRANSFER" | "UNSUPPORTED";
  productFamily: "APPAREL" | "PRINTED_PACKAGING" | "BANNER" | "STICKER" | "DTF_TRANSFER";
}>;

type ProductUpdateResult = Readonly<{ count: number }>;

type CatalogTx = Readonly<{
  product: Readonly<{
    findUnique: () => Promise<ProductRecord | null>;
    updateMany: (args?: unknown) => Promise<ProductUpdateResult>;
  }>;
  category: Readonly<{
    findUnique: () => Promise<{ id: string } | null>;
  }>;
  auditEvent: Readonly<{
    create: (args?: unknown) => Promise<unknown>;
  }>;
}>;

type CatalogDbMock = Readonly<{
  category: Readonly<{
    findUnique: () => Promise<{ id: string } | null>;
  }>;
  $transaction: <T>(fn: (tx: CatalogTx) => Promise<T>) => Promise<T>;
}>;

test("catalog edit route requires update permission and exposes only edit controls", async () => {
  const [page, route, form] = await Promise.all([
    readFile(new URL("../app/admin/catalog/[productId]/edit/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/catalog/[productId]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../components/admin/AdminCatalogEditForm.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(page, /ADMIN_PERMISSIONS\.CATALOG_UPDATE/);
  assert.match(page, /AdminCatalogEditForm/);
  assert.ok(route.indexOf("requireAdminApiPermission") < route.indexOf("updateProductBasics"));
  assert.match(form, /Save Changes/);
  assert.match(form, /Cancel/);
  assert.match(form, /name="handle"/);
  assert.match(form, /Current preview:/);
  assert.match(form, /Customization eligible/);
  assert.doesNotMatch(form, /Activate|Archive|Restore|Add Variant|Manage Images|Production Method/);
});

test("updateProductBasics updates approved fields, increments version, and writes one audit event", async () => {
  const category = { id: "cat_2", status: "ACTIVE" as const };
  const updateCalls: unknown[] = [];
  const auditCalls: unknown[] = [];
  const db: CatalogDbMock = {
    category: {
      findUnique: async () => category,
    },
    $transaction: async <T>(fn: (tx: CatalogTx) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_1", slug: "draft-product", version: 1, status: "DRAFT", categoryId: "cat_1", name: "Old", description: "Old desc", customizationEligible: false, shippingClass: "UNSUPPORTED", taxClass: "UNSUPPORTED", productFamily: "APPAREL" }),
        updateMany: async (args: unknown) => { updateCalls.push(args); return { count: 1 }; },
      },
      category: { findUnique: async () => category },
      auditEvent: { create: async (args: unknown) => { auditCalls.push(args); return args; } },
    }),
  };

  const result = await updateProductBasics(db as unknown as Parameters<typeof updateProductBasics>[0], principal, {
    productId: "prod_1",
    expectedVersion: 1,
    name: "Updated Name",
    handle: "updated-name",
    categoryId: "cat_2",
    productFamily: "PRINTED_PACKAGING",
    description: "Updated description",
    customizationEligible: true,
    shippingClass: "APPAREL",
    taxClass: "PRINTED_PACKAGING",
  });

  assert.equal(result.version, 2);
  assert.equal(result.name, "Updated Name");
  assert.equal(result.slug, "updated-name");
  assert.equal(updateCalls.length, 1);
  assert.equal(auditCalls.length, 1);
  const audit = auditCalls[0] as { data: { action: string; metadata: Record<string, unknown> } };
  assert.equal(audit.data.action, "catalog.product_updated");
  assert.equal(audit.data.metadata.previousVersion, 1);
  assert.equal(audit.data.metadata.newVersion, 2);
});

test("updateProductBasics toggles customization eligibility in both directions", async () => {
  const category = { id: "cat_2", status: "ACTIVE" as const };
  const auditCalls: unknown[] = [];
  const updateCalls: unknown[] = [];
  const db: CatalogDbMock = {
    category: { findUnique: async () => category },
    $transaction: async <T>(fn: (tx: CatalogTx) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_1", slug: "draft-product", version: 1, status: "DRAFT", categoryId: "cat_1", name: "Old", description: "", customizationEligible: false, shippingClass: "UNSUPPORTED", taxClass: "UNSUPPORTED", productFamily: "APPAREL" }),
        updateMany: async (args: unknown) => { updateCalls.push(args); return { count: 1 }; },
      },
      category: { findUnique: async () => category },
      auditEvent: { create: async (args: unknown) => { auditCalls.push(args); return args; } },
    }),
  };

  const enabled = await updateProductBasics(db as unknown as Parameters<typeof updateProductBasics>[0], principal, {
    productId: "prod_1",
    expectedVersion: 1,
    name: "Updated Name",
    handle: "updated-name",
    categoryId: "cat_2",
    productFamily: "APPAREL",
    customizationEligible: true,
  });

  assert.equal(enabled.customizationEligible, true);
  assert.equal(enabled.version, 2);
  assert.equal(updateCalls.length, 1);
  assert.equal(auditCalls.length, 1);

  const disabledDb = {
    category: { findUnique: async () => category },
    $transaction: async <T>(fn: (tx: CatalogTx) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_1", slug: "updated-name", version: 2, status: "DRAFT", categoryId: "cat_2", name: "Updated Name", description: "", customizationEligible: true, shippingClass: "UNSUPPORTED", taxClass: "UNSUPPORTED", productFamily: "APPAREL" }),
        updateMany: async () => ({ count: 1 }),
      },
      category: { findUnique: async () => category },
      auditEvent: { create: async () => ({}) },
    }),
  };

  const disabled = await updateProductBasics(disabledDb as unknown as Parameters<typeof updateProductBasics>[0], principal, {
    productId: "prod_1",
    expectedVersion: 2,
    name: "Updated Name",
    handle: "updated-name",
    categoryId: "cat_2",
    productFamily: "APPAREL",
    customizationEligible: false,
  });

  assert.equal(disabled.customizationEligible, false);
  assert.equal(disabled.version, 3);
});

test("updateProductBasics rejects stale writes, duplicate handles, and non-draft handle changes", async () => {
  const staleDb: CatalogDbMock = {
    category: { findUnique: async () => ({ id: "cat_1", status: "ACTIVE" as const }) },
    $transaction: async <T>(fn: (tx: CatalogTx) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_1", slug: "draft-product", version: 2, status: "DRAFT", categoryId: "cat_1", name: "Old", description: "", customizationEligible: false, shippingClass: "UNSUPPORTED", taxClass: "UNSUPPORTED", productFamily: "APPAREL" }),
        updateMany: async () => ({ count: 0 }),
      },
      category: { findUnique: async () => ({ id: "cat_1", status: "ACTIVE" as const }) },
      auditEvent: { create: async () => ({}) },
    }),
  };

  await assert.rejects(() => updateProductBasics(staleDb as unknown as Parameters<typeof updateProductBasics>[0], principal, {
    productId: "prod_1",
    expectedVersion: 1,
    name: "Updated Name",
    handle: "updated-name",
    categoryId: "cat_1",
    productFamily: "APPAREL",
  }), /changed after you opened it/);

  const duplicateDb: CatalogDbMock = {
    category: { findUnique: async () => ({ id: "cat_2", status: "ACTIVE" as const }) },
    $transaction: async <T>(fn: (tx: CatalogTx) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_1", slug: "draft-product", version: 1, status: "DRAFT", categoryId: "cat_1", name: "Old", description: "", customizationEligible: false, shippingClass: "UNSUPPORTED", taxClass: "UNSUPPORTED", productFamily: "APPAREL" }),
        updateMany: async () => { throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" } as never); },
      },
      category: { findUnique: async () => ({ id: "cat_2", status: "ACTIVE" as const }) },
      auditEvent: { create: async () => ({}) },
    }),
  };

  await assert.rejects(() => updateProductBasics(duplicateDb as unknown as Parameters<typeof updateProductBasics>[0], principal, {
    productId: "prod_1",
    expectedVersion: 1,
    name: "Updated Name",
    handle: "other-handle",
    categoryId: "cat_2",
    productFamily: "APPAREL",
  }), /already exists/);

  const activeHandleDb: CatalogDbMock = {
    category: { findUnique: async () => ({ id: "cat_1", status: "ACTIVE" as const }) },
    $transaction: async <T>(fn: (tx: CatalogTx) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_1", slug: "active-product", version: 1, status: "ACTIVE", categoryId: "cat_1", name: "Old", description: "", customizationEligible: false, shippingClass: "UNSUPPORTED", taxClass: "UNSUPPORTED", productFamily: "APPAREL" }),
        updateMany: async () => ({ count: 1 }),
      },
      category: { findUnique: async () => ({ id: "cat_1", status: "ACTIVE" as const }) },
      auditEvent: { create: async () => ({}) },
    }),
  };

  await assert.rejects(() => updateProductBasics(activeHandleDb as unknown as Parameters<typeof updateProductBasics>[0], principal, {
    productId: "prod_1",
    expectedVersion: 1,
    name: "Updated Name",
    handle: "new-handle",
    categoryId: "cat_1",
    productFamily: "APPAREL",
  }), /draft/);

  const activeDb: CatalogDbMock = {
    category: { findUnique: async () => ({ id: "cat_1" }) },
    $transaction: async <T>(fn: (tx: CatalogTx) => Promise<T>) => fn({
      product: {
        findUnique: async () => ({ id: "prod_1", slug: "active-product", version: 1, status: "ACTIVE", categoryId: "cat_1", name: "Old", description: "", customizationEligible: false, shippingClass: "UNSUPPORTED", taxClass: "UNSUPPORTED", productFamily: "APPAREL" }),
        updateMany: async () => ({ count: 1 }),
      },
      category: { findUnique: async () => ({ id: "cat_1" }) },
      auditEvent: { create: async () => ({}) },
    }),
  };

  await assert.rejects(() => updateProductBasics(activeDb as unknown as Parameters<typeof updateProductBasics>[0], principal, {
    productId: "prod_1",
    expectedVersion: 1,
    name: "Updated Name",
    handle: "changed-handle",
    categoryId: "cat_1",
    productFamily: "APPAREL",
  }), /draft/);
});

test("duplicate handle response renders a sanitized field-level error", async () => {
  const [route, form] = await Promise.all([
    readFile(new URL("../app/api/admin/catalog/[productId]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../components/admin/AdminCatalogEditForm.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(route, /fieldErrors: \{ handle: error\.message \}/);
  assert.match(form, /fieldErrors\.handle/);
  assert.match(form, /The product could not be updated\./);
});
