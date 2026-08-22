import "server-only";
import { prisma } from "../prisma.ts";
import { Prisma } from "../generated/prisma/client.ts";
import { recordAuditEvent } from "../admin/audit.ts";
import { AdminAuthError } from "../admin/auth/errors.ts";
import type { AdminPrincipal } from "../admin/auth/types.ts";

export type ProductionMethodStatus = "ACTIVE" | "ARCHIVED";

export type ProductionMethodAdminDto = Readonly<{
  id: string;
  code: string;
  version: number;
  name: string;
  description: string | null;
  active: boolean;
  productCount: number;
  createdAt: string;
  updatedAt: string;
}>;

export type ProductionMethodDetailDto = ProductionMethodAdminDto & Readonly<{
  assignedProducts: ReadonlyArray<Readonly<{ id: string; name: string; slug: string; status: string }>>;
}>;

export type ProductProductionMethodAssignmentDto = Readonly<{
  id: string;
  name: string;
  code: string;
  status: string;
  assigned: boolean;
}>;

type Tx = PrismaClientLike;

type PrismaClientLike = Pick<typeof prisma, "productionMethod" | "product" | "productProductionMethod" | "auditEvent" | "$transaction">;

function sanitizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9_:-]+/g, "-");
}

function ensureMethodInput(input: { code: string; name: string; description?: string | null }) {
  const code = sanitizeCode(input.code);
  const name = input.name.trim();
  const description = input.description?.trim() || null;
  if (!code) throw new AdminAuthError("VALIDATION_ERROR", "Code is required.", 400);
  if (!name) throw new AdminAuthError("VALIDATION_ERROR", "Name is required.", 400);
  return { code, name, description };
}

function duplicateCodeError() {
  return new AdminAuthError("DUPLICATE_CODE", "A production method with this code already exists.", 409);
}

async function assertMethodExists(tx: Tx, methodId: string) {
  const method = await tx.productionMethod.findUnique({ where: { id: methodId }, select: { id: true, active: true } });
  if (!method) throw new AdminAuthError("NOT_FOUND", "Production Method was not found.", 404);
  return method;
}

async function assertProductExists(tx: Tx, productId: string) {
  const product = await tx.product.findUnique({ where: { id: productId }, select: { id: true, name: true } });
  if (!product) throw new AdminAuthError("NOT_FOUND", "Product was not found.", 404);
  return product;
}

async function methodHasAssignments(tx: Tx, methodId: string) {
  return tx.productProductionMethod.count({ where: { productionMethodId: methodId } });
}

export async function listProductionMethodsAdmin(page: number, pageSize: number, q?: string) {
  const where = q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { code: { contains: q, mode: "insensitive" as const } }] } : {};
  const [rows, total] = await prisma.$transaction([
    prisma.productionMethod.findMany({
      where,
      select: {
        id: true,
        code: true,
        version: true,
        name: true,
        description: true,
        active: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { products: true } },
      },
      orderBy: [{ active: "desc" }, { name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.productionMethod.count({ where }),
  ]);
  return {
    items: rows.map((row) => Object.freeze({
      id: row.id,
      code: row.code,
      version: row.version,
      name: row.name,
      description: row.description,
      active: row.active,
      productCount: row._count.products,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }) satisfies ProductionMethodAdminDto),
    total,
  };
}

export async function getProductionMethodAdmin(methodId: string): Promise<ProductionMethodDetailDto | null> {
  const row = await prisma.productionMethod.findUnique({
    where: { id: methodId },
    select: {
      id: true,
      code: true,
      version: true,
      name: true,
      description: true,
      active: true,
      createdAt: true,
      updatedAt: true,
      products: {
        select: {
          product: { select: { id: true, name: true, slug: true, status: true } },
        },
        orderBy: { product: { name: "asc" } },
      },
      _count: { select: { products: true } },
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    version: row.version,
    name: row.name,
    description: row.description,
    active: row.active,
    productCount: row._count.products,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    assignedProducts: row.products.map(({ product }) => product),
  };
}

export async function canEditProductionMethodCode(methodId: string) {
  const count = await prisma.productProductionMethod.count({ where: { productionMethodId: methodId } });
  return count === 0;
}

export async function createProductionMethod(principal: AdminPrincipal, input: { code: string; name: string; description?: string | null }) {
  const data = ensureMethodInput(input);
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.productionMethod.create({ data });
      await recordAuditEvent(tx as never, principal, { action: "production.method_created", resourceType: "ProductionMethod", resourceId: row.id, metadata: { productionMethodId: row.id, code: row.code, name: row.name } });
      return row;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw duplicateCodeError();
    throw error;
  }
}

export async function updateProductionMethod(principal: AdminPrincipal, input: { methodId: string; expectedVersion: number; code: string; name: string; description?: string | null }) {
  const data = ensureMethodInput(input);
  try {
    return await prisma.$transaction(async (tx) => {
      const current = await tx.productionMethod.findUnique({ where: { id: input.methodId }, select: { id: true, code: true, version: true } });
      if (!current) throw new AdminAuthError("NOT_FOUND", "Production Method was not found.", 404);
      if (current.version !== input.expectedVersion) throw new AdminAuthError("CONFLICT", "Production Method was modified by another operator.", 409);
      const codeLocked = (await methodHasAssignments(tx, input.methodId)) > 0;
      if (codeLocked && data.code !== current.code) throw new AdminAuthError("INVALID_REQUEST", "Production Method code is locked after assignment.", 400);
      const row = await tx.productionMethod.update({ where: { id: input.methodId }, data: { ...data, version: { increment: 1 } } });
      await recordAuditEvent(tx as never, principal, { action: "production.method_updated", resourceType: "ProductionMethod", resourceId: row.id, metadata: { productionMethodId: row.id, code: row.code, name: row.name, version: row.version } });
      return row;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw duplicateCodeError();
    throw error;
  }
}

export async function archiveProductionMethod(principal: AdminPrincipal, methodId: string, expectedVersion: number) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.productionMethod.findUnique({ where: { id: methodId }, select: { id: true, active: true, version: true } });
    if (!current) throw new AdminAuthError("NOT_FOUND", "Production Method was not found.", 404);
    if (current.version !== expectedVersion) throw new AdminAuthError("CONFLICT", "Production Method was modified by another operator.", 409);
    if (!current.active) return current;
    const row = await tx.productionMethod.update({ where: { id: methodId }, data: { active: false, version: { increment: 1 } } });
    await recordAuditEvent(tx as never, principal, { action: "production.method_archived", resourceType: "ProductionMethod", resourceId: row.id, metadata: { productionMethodId: row.id } });
    return row;
  });
}

export async function restoreProductionMethod(principal: AdminPrincipal, methodId: string, expectedVersion: number) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.productionMethod.findUnique({ where: { id: methodId }, select: { id: true, active: true, version: true } });
    if (!current) throw new AdminAuthError("NOT_FOUND", "Production Method was not found.", 404);
    if (current.version !== expectedVersion) throw new AdminAuthError("CONFLICT", "Production Method was modified by another operator.", 409);
    if (current.active) return current;
    const row = await tx.productionMethod.update({ where: { id: methodId }, data: { active: true, version: { increment: 1 } } });
    await recordAuditEvent(tx as never, principal, { action: "production.method_restored", resourceType: "ProductionMethod", resourceId: row.id, metadata: { productionMethodId: row.id } });
    return row;
  });
}

export async function listAssignableProductionMethods(productId: string): Promise<ReadonlyArray<ProductProductionMethodAssignmentDto>> {
  const [assigned, methods] = await prisma.$transaction([
    prisma.productProductionMethod.findMany({ where: { productId }, select: { productionMethodId: true } }),
    prisma.productionMethod.findMany({ where: { active: true }, select: { id: true, name: true, code: true, active: true } , orderBy: [{ name: "asc" }, { id: "asc" }], take: 200 }),
  ]);
  const assignedSet = new Set(assigned.map((row) => row.productionMethodId));
  return methods.map((method) => Object.freeze({ id: method.id, name: method.name, code: method.code, status: method.active ? "ACTIVE" : "ARCHIVED", assigned: assignedSet.has(method.id) }));
}

export async function listProductProductionMethods(productId: string) {
  const rows = await prisma.productProductionMethod.findMany({
    where: { productId },
    select: {
      isDefault: true,
      productionMethod: { select: { id: true, code: true, name: true, description: true, active: true, version: true } },
    },
    orderBy: { productionMethodId: "asc" },
  });
  return rows.map((row) => Object.freeze({
    id: row.productionMethod.id,
    code: row.productionMethod.code,
    name: row.productionMethod.name,
    description: row.productionMethod.description,
    active: row.productionMethod.active,
    version: row.productionMethod.version,
    isDefault: row.isDefault,
  }));
}

export async function assignProductionMethodsToProduct(principal: AdminPrincipal, productId: string, productionMethodIds: string[]) {
  const uniqueIds = [...new Set(productionMethodIds)];
  return prisma.$transaction(async (tx) => {
    await assertProductExists(tx, productId);
    const methods = await tx.productionMethod.findMany({ where: { id: { in: uniqueIds } }, select: { id: true, active: true } });
    if (methods.length !== uniqueIds.length) throw new AdminAuthError("NOT_FOUND", "One or more Production Methods were not found.", 404);
    if (methods.some((method) => !method.active)) throw new AdminAuthError("CONFLICT", "Archived Production Methods cannot be newly assigned.", 409);
    await tx.productProductionMethod.createMany({ data: uniqueIds.map((productionMethodId) => ({ productId, productionMethodId })), skipDuplicates: true });
    await recordAuditEvent(tx as never, principal, { action: "production.methods_assigned", resourceType: "Product", resourceId: productId, metadata: { productId, productionMethodIds: uniqueIds.join(",") } });
  });
}

export async function unassignProductionMethodFromProduct(principal: AdminPrincipal, productId: string, productionMethodId: string) {
  return prisma.$transaction(async (tx) => {
    await assertProductExists(tx, productId);
    await assertMethodExists(tx, productionMethodId);
    await tx.productProductionMethod.deleteMany({ where: { productId, productionMethodId } });
    await recordAuditEvent(tx as never, principal, { action: "production.method_unassigned", resourceType: "Product", resourceId: productId, metadata: { productId, productionMethodId } });
  });
}

export async function getProductProductionMethodsAdmin(productId: string) {
  const [product, assigned, activeMethods] = await prisma.$transaction([
    prisma.product.findUnique({ where: { id: productId }, select: { id: true, name: true, slug: true, status: true } }),
    prisma.productProductionMethod.findMany({
      where: { productId },
      select: {
        isDefault: true,
        productionMethod: { select: { id: true, code: true, name: true, active: true } },
      },
      orderBy: { productionMethod: { name: "asc" } },
    }),
    prisma.productionMethod.findMany({
      where: { active: true },
      select: { id: true, code: true, name: true, active: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: 200,
    }),
  ]);
  if (!product) return null;
  const assignedIds = new Set(assigned.map((row) => row.productionMethod.id));
  return {
    product,
    assigned: assigned.map((row) => row.productionMethod),
    available: activeMethods.map((method) => ({ ...method, assigned: assignedIds.has(method.id) })),
  };
}
