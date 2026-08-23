import "server-only";
import { Prisma } from "../../generated/prisma/client.ts";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { AdminPrincipal } from "../auth/types.ts";
import { AdminAuthError } from "../auth/errors.ts";
import { recordAuditEvent } from "../audit.ts";

export type CategoryStatus = "ACTIVE" | "ARCHIVED";

type CategoryDatabase = PrismaClient;

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  status: CategoryStatus;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  _count: { products: number };
};

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function normalizeSlug(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
}

function validateName(value: string) {
  const name = value.trim();
  if (!name || name.length > 120) throw new AdminAuthError("INVALID_REQUEST", "Category name is invalid.", 400);
  return name;
}

function validateSlug(value: string) {
  const slug = normalizeSlug(value);
  if (!slug || slug.length > 80 || !slugPattern.test(slug)) throw new AdminAuthError("INVALID_REQUEST", "Category slug is invalid.", 400);
  return slug;
}

function toDto(row: CategoryRow) {
  return Object.freeze({
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    version: row.version,
    productCount: row._count.products,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export async function listCategories(database: CategoryDatabase, query: { q?: string; status?: CategoryStatus; page: number; pageSize: number }) {
  const where: Prisma.CategoryWhereInput = {};
  if (query.q) {
    where.OR = [
      { name: { contains: query.q, mode: "insensitive" } },
      { slug: { contains: query.q, mode: "insensitive" } },
    ];
  }
  if (query.status) where.status = query.status;
  const [rows, total] = await Promise.all([
    database.category.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: { id: true, name: true, slug: true, status: true, version: true, createdAt: true, updatedAt: true, _count: { select: { products: true } } },
    }) as Promise<CategoryRow[]>,
    database.category.count({ where }),
  ]);
  return { items: rows.map(toDto), total, page: query.page, pageSize: query.pageSize };
}

export async function listActiveCategories(database: CategoryDatabase) {
  const rows = await database.category.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, slug: true, status: true, version: true, createdAt: true, updatedAt: true, _count: { select: { products: true } } },
    take: 100,
  }) as CategoryRow[];
  return rows.map(toDto);
}

export async function getCategory(database: CategoryDatabase, categoryId: string) {
  const row = await database.category.findUnique({
    where: { id: categoryId },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      version: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { products: true } },
      products: { select: { id: true, name: true, slug: true, status: true, version: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 25 },
    },
  });
  if (!row) return null;
  return Object.freeze({
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    version: row.version,
    productCount: row._count.products,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    products: row.products.map((product) => Object.freeze(product)),
  });
}

export async function getCategoryForProductSelection(database: CategoryDatabase, currentCategoryId?: string) {
  const categories = await listActiveCategories(database);
  if (!currentCategoryId) return categories;
  const current = await database.category.findUnique({
    where: { id: currentCategoryId },
    select: { id: true, name: true, slug: true, status: true, version: true, createdAt: true, updatedAt: true, _count: { select: { products: true } } },
  });
  if (!current || current.status === "ACTIVE") return categories;
  return [{ ...toDto(current as CategoryRow) }, ...categories.filter((category) => category.id !== current.id)];
}

export async function createCategory(database: CategoryDatabase, principal: AdminPrincipal, input: { name: string; slug: string }) {
  try {
    const name = validateName(input.name);
    const slug = validateSlug(input.slug);
    return await database.$transaction(async (tx) => {
      const created = await tx.category.create({
        data: { name, slug, status: "ACTIVE", version: 1 },
        select: { id: true, name: true, slug: true, status: true, version: true, createdAt: true, updatedAt: true, _count: { select: { products: true } } },
      });
      await recordAuditEvent(tx as never, principal, { action: "catalog.category_created", resourceType: "Category", resourceId: created.id, metadata: { categoryId: created.id, name: created.name, slug: created.slug, status: created.status, version: created.version } });
      return toDto(created as CategoryRow);
    });
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AdminAuthError("DUPLICATE_CATEGORY", "A category with this slug already exists.", 409);
    }
    throw new AdminAuthError("ADMIN_UNAVAILABLE", "The category could not be created.", 503);
  }
}

export async function updateCategory(database: CategoryDatabase, principal: AdminPrincipal, input: { categoryId: string; expectedVersion: number; name: string; slug: string }) {
  try {
    const categoryId = input.categoryId.trim();
    if (!categoryId) throw new AdminAuthError("INVALID_REQUEST", "Category ID is invalid.", 400);
    const expectedVersion = Number.isInteger(input.expectedVersion) && input.expectedVersion > 0 ? input.expectedVersion : NaN;
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new AdminAuthError("INVALID_REQUEST", "Category version is invalid.", 400);
    const name = validateName(input.name);
    const slug = validateSlug(input.slug);
    return await database.$transaction(async (tx) => {
      const current = await tx.category.findUnique({ where: { id: categoryId }, select: { id: true, name: true, slug: true, status: true, version: true } });
      if (!current) throw new AdminAuthError("NOT_FOUND", "The category could not be found.", 404);
      if (current.version !== expectedVersion) throw new AdminAuthError("STALE_CATEGORY", "This category changed after you opened it. Reload the latest version before saving.", 409);
      const updated = await tx.category.updateMany({ where: { id: categoryId, version: expectedVersion }, data: { name, slug, version: { increment: 1 } } });
      if (updated.count !== 1) throw new AdminAuthError("STALE_CATEGORY", "This category changed after you opened it. Reload the latest version before saving.", 409);
      const next = await tx.category.findUnique({ where: { id: categoryId }, select: { id: true, name: true, slug: true, status: true, version: true, createdAt: true, updatedAt: true, _count: { select: { products: true } } } });
      if (!next) throw new AdminAuthError("NOT_FOUND", "The category could not be found.", 404);
      await recordAuditEvent(tx as never, principal, { action: "catalog.category_updated", resourceType: "Category", resourceId: categoryId, metadata: { categoryId, previousVersion: current.version, newVersion: next.version, changedFields: [current.name !== name ? "name" : null, current.slug !== slug ? "slug" : null].filter((value): value is string => value !== null).join(",") } });
      return toDto(next as CategoryRow);
    });
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AdminAuthError("DUPLICATE_CATEGORY", "A category with this slug already exists.", 409);
    }
    throw new AdminAuthError("ADMIN_UNAVAILABLE", "The category could not be updated.", 503);
  }
}

async function transitionCategory(database: CategoryDatabase, principal: AdminPrincipal, input: { categoryId: string; expectedVersion: number; expectedStatus: CategoryStatus; nextStatus: CategoryStatus; auditAction: string; failureMessage: string }) {
  try {
    const categoryId = input.categoryId.trim();
    if (!categoryId) throw new AdminAuthError("INVALID_REQUEST", "Category ID is invalid.", 400);
    const expectedVersion = Number.isInteger(input.expectedVersion) && input.expectedVersion > 0 ? input.expectedVersion : NaN;
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new AdminAuthError("INVALID_REQUEST", "Category version is invalid.", 400);
    return await database.$transaction(async (tx) => {
      const current = await tx.category.findUnique({ where: { id: categoryId }, select: { id: true, name: true, slug: true, status: true, version: true } });
      if (!current) throw new AdminAuthError("NOT_FOUND", "The category could not be found.", 404);
      if (current.version !== expectedVersion) throw new AdminAuthError("STALE_CATEGORY", "This category changed after you opened it. Reload the latest version before saving.", 409);
      if (current.status !== input.expectedStatus) throw new AdminAuthError("INVALID_REQUEST", `Only ${input.expectedStatus.toLowerCase()} categories can be ${input.nextStatus.toLowerCase()}.`, 400);
      const updated = await tx.category.updateMany({ where: { id: categoryId, version: expectedVersion, status: input.expectedStatus }, data: { status: input.nextStatus, version: { increment: 1 } } });
      if (updated.count !== 1) throw new AdminAuthError("STALE_CATEGORY", "This category changed after you opened it. Reload the latest version before saving.", 409);
      const next = await tx.category.findUnique({ where: { id: categoryId }, select: { id: true, name: true, slug: true, status: true, version: true, createdAt: true, updatedAt: true, _count: { select: { products: true } } } });
      if (!next) throw new AdminAuthError("NOT_FOUND", "The category could not be found.", 404);
      await recordAuditEvent(tx as never, principal, { action: input.auditAction, resourceType: "Category", resourceId: categoryId, metadata: { categoryId, previousStatus: current.status, newStatus: input.nextStatus, previousVersion: expectedVersion, newVersion: next.version } });
      return toDto(next as CategoryRow);
    });
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    throw new AdminAuthError("ADMIN_UNAVAILABLE", input.failureMessage, 503);
  }
}

export async function archiveCategory(database: CategoryDatabase, principal: AdminPrincipal, input: { categoryId: string; expectedVersion: number }) {
  return transitionCategory(database, principal, { ...input, expectedStatus: "ACTIVE", nextStatus: "ARCHIVED", auditAction: "catalog.category_archived", failureMessage: "The category could not be archived." });
}

export async function restoreCategory(database: CategoryDatabase, principal: AdminPrincipal, input: { categoryId: string; expectedVersion: number }) {
  return transitionCategory(database, principal, { ...input, expectedStatus: "ARCHIVED", nextStatus: "ACTIVE", auditAction: "catalog.category_restored", failureMessage: "The category could not be restored." });
}
