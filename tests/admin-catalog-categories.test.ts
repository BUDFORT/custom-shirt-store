import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Prisma } from "../lib/generated/prisma/client.ts";
import { createCategory, updateCategory, archiveCategory, restoreCategory, getCategoryForProductSelection } from "../lib/admin/catalog/categories.ts";
import { createDraftProduct } from "../lib/admin/catalog/commands.ts";
import type { AdminPrincipal } from "../lib/admin/auth/types.ts";

const principal: AdminPrincipal = { subject: "operator", role: "ADMIN", sessionId: "session", expiresAt: new Date(Date.now() + 60_000).toISOString(), csrfToken: "csrf" };

test("category routes and pages are present", async () => {
  const [listPage, createPage, detailPage, editPage, route, detailRoute] = await Promise.all([
    readFile(new URL("../app/admin/catalog/categories/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/catalog/categories/new/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/catalog/categories/[categoryId]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/catalog/categories/[categoryId]/edit/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/catalog/categories/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/catalog/categories/[categoryId]/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(listPage, /Create Category/);
  assert.match(createPage, /AdminCategoryForm/);
  assert.match(detailPage, /Archive|Restore/);
  assert.match(editPage, /AdminCategoryForm/);
  assert.match(route, /createCategory/);
  assert.match(detailRoute, /updateCategory/);
});

test("createCategory persists active versioned categories and writes one audit event", async () => {
  const auditCalls: unknown[] = [];
  const db = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({
      category: {
        create: async () => ({ id: "cat_1", name: "Mylar Bags", slug: "mylar-bags", status: "ACTIVE", version: 1, createdAt: new Date("2026-08-23T00:00:00Z"), updatedAt: new Date("2026-08-23T00:00:00Z"), _count: { products: 0 } }),
      },
      auditEvent: {
        create: async (args: unknown) => { auditCalls.push(args); return args; },
      },
    }),
  };
  const result = await createCategory(db as never, principal, { name: "Mylar Bags", slug: "Mylar Bags" });
  assert.equal(result.status, "ACTIVE");
  assert.equal(result.version, 1);
  assert.equal(result.slug, "mylar-bags");
  assert.equal(auditCalls.length, 1);
});

test("updateCategory increments version and rejects stale or duplicate slugs", async () => {
  const auditCalls: unknown[] = [];
  let currentVersion = 1;
  const db = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({
      category: {
        findUnique: async () => ({ id: "cat_1", name: currentVersion === 1 ? "Mylar Bags" : "Mylar Packaging", slug: currentVersion === 1 ? "mylar-bags" : "mylar-packaging", status: "ACTIVE", version: currentVersion, createdAt: new Date("2026-08-23T00:00:00Z"), updatedAt: new Date("2026-08-23T00:00:00Z"), _count: { products: 0 } }),
        updateMany: async () => { currentVersion += 1; return { count: 1 }; },
      },
      auditEvent: { create: async (args: unknown) => { auditCalls.push(args); return args; } },
    }),
  };
  const result = await updateCategory(db as never, principal, { categoryId: "cat_1", expectedVersion: 1, name: "Mylar Packaging", slug: "Mylar Packaging" });
  assert.equal(result.version, 2);
  assert.equal(auditCalls.length, 1);
  currentVersion = 2;
  const staleDb = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({
      category: {
        findUnique: async (args?: { where?: { id: string } }) => (args?.where?.id === "cat_1" ? { id: "cat_1", name: "Mylar Packaging", slug: "mylar-packaging", status: "ACTIVE", version: 2, createdAt: new Date("2026-08-23T00:00:00Z"), updatedAt: new Date("2026-08-23T00:00:00Z"), _count: { products: 0 } } : null),
        updateMany: async () => ({ count: 0 }),
      },
      auditEvent: { create: async () => ({}) },
    }),
  };
  await assert.rejects(() => updateCategory(staleDb as never, principal, { categoryId: "cat_1", expectedVersion: 1, name: "Mylar Packaging", slug: "Mylar Packaging" }), /changed after you opened it/);

  const duplicateDb = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({
      category: {
        findUnique: async () => ({ id: "cat_1", name: "Mylar Bags", slug: "mylar-bags", status: "ACTIVE", version: 1, createdAt: new Date("2026-08-23T00:00:00Z"), updatedAt: new Date("2026-08-23T00:00:00Z"), _count: { products: 0 } }),
        updateMany: async () => { throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" } as never); },
      },
      auditEvent: { create: async () => ({}) },
    }),
  };
  await assert.rejects(() => updateCategory(duplicateDb as never, principal, { categoryId: "cat_1", expectedVersion: 1, name: "Mylar Bags", slug: "mylar bags" }), /already exists/);
});

test("archive and restore categories preserve product relationships and version", async () => {
  const auditCalls: unknown[] = [];
  let status: "ACTIVE" | "ARCHIVED" = "ACTIVE";
  let version = 1;
  const archivedDb = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({
      category: {
        findUnique: async (args?: { where?: { id: string } }) => (args?.where?.id === "cat_1" ? { id: "cat_1", name: "Mylar Bags", slug: "mylar-bags", status, version, createdAt: new Date("2026-08-23T00:00:00Z"), updatedAt: new Date("2026-08-23T00:00:00Z"), _count: { products: 0 } } : null),
        updateMany: async () => { status = "ARCHIVED"; version += 1; return { count: 1 }; },
      },
      auditEvent: { create: async (args: unknown) => { auditCalls.push(args); return args; } },
    }),
  };
  const archived = await archiveCategory(archivedDb as never, principal, { categoryId: "cat_1", expectedVersion: 1 });
  assert.equal(archived.status, "ARCHIVED");
  assert.equal(archived.version, 2);
  status = "ARCHIVED";
  const restoredDb = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({
      category: {
        findUnique: async (args?: { where?: { id: string } }) => (args?.where?.id === "cat_1" ? { id: "cat_1", name: "Mylar Bags", slug: "mylar-bags", status, version, createdAt: new Date("2026-08-23T00:00:00Z"), updatedAt: new Date("2026-08-23T00:00:00Z"), _count: { products: 0 } } : null),
        updateMany: async () => { status = "ACTIVE"; version += 1; return { count: 1 }; },
      },
      auditEvent: { create: async (args: unknown) => { auditCalls.push(args); return args; } },
    }),
  };
  const restored = await restoreCategory(restoredDb as never, principal, { categoryId: "cat_1", expectedVersion: 2 });
  assert.equal(restored.status, "ACTIVE");
  assert.equal(restored.version, 3);
  assert.equal(auditCalls.length, 2);
});

test("active-only selection keeps archived current category visible for product edit", async () => {
  const db = {
      category: {
        findMany: async () => ([{ id: "cat_active", name: "Active", slug: "active", status: "ACTIVE", version: 1, createdAt: new Date(), updatedAt: new Date(), _count: { products: 0 } }]),
        findUnique: async ({ where }: { where: { id: string } }) => where.id === "cat_archived" ? { id: "cat_archived", name: "Archived", slug: "archived", status: "ARCHIVED", version: 2, createdAt: new Date(), updatedAt: new Date(), _count: { products: 1 } } : null,
      },
  };
  const categories = await getCategoryForProductSelection(db as never, "cat_archived");
  assert.equal(categories[0].id, "cat_archived");
  assert.equal(categories[0].status, "ARCHIVED");
  assert.equal(categories[1].status, "ACTIVE");
});

test("zero-seed product flow can use a freshly created category", async () => {
  const category = { id: "cat_new", name: "Mylar Bags", slug: "mylar-bags" };
  const db = {
      category: { findUnique: async () => ({ ...category, status: "ACTIVE" }) },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({
      product: { create: async () => ({ id: "prod_1", slug: "mylar-bags-product", name: "Mylar Bags", version: 1, status: "DRAFT", categoryId: category.id, productFamily: "APPAREL" }) },
      auditEvent: { create: async () => ({}) },
    }),
  };
  const result = await createDraftProduct(db as never, principal, {
    name: "Mylar Bags",
    handle: "Mylar Bags Product",
    categoryId: category.id,
    productFamily: "APPAREL",
  });
  assert.equal(result.categoryId, category.id);
});
