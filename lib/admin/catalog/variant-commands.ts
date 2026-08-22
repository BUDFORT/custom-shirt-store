import "server-only";
import { Prisma } from "../../generated/prisma/client.ts";
import type { AdminPrincipal } from "../auth/types.ts";
import { AdminAuthError } from "../auth/errors.ts";
import { recordAuditEvent } from "../audit.ts";

type VariantDatabase = Readonly<{
  product: Readonly<{ findUnique: (args: unknown) => Promise<{ id: string } | null> }>;
  productVariant: Readonly<{
    create: (args: unknown) => Promise<{ id: string; productId: string; sku: string; color: string; size: string; priceCents: number; version: number }>;
    findUnique: (args: unknown) => Promise<{ id: string; productId: string; sku: string; version: number; color: string; size: string; priceCents: number } | null>;
    updateMany: (args: unknown) => Promise<{ count: number }>;
  }>;
  inventoryTransaction: Readonly<{ count: (args: unknown) => Promise<number> }>;
  purchaseReceiptLine: Readonly<{ count: (args: unknown) => Promise<number> }>;
  orderItem: Readonly<{ count: (args: unknown) => Promise<number> }>;
  auditEvent: Readonly<{ create: (args: unknown) => Promise<unknown> }>;
  $transaction: <T>(fn: (tx: VariantDatabase) => Promise<T>) => Promise<T>;
}>;
type CreateVariantInput = Readonly<{
  productId: string;
  sku: string;
  color: string;
  size: string;
  priceCents: number;
}>;
type UpdateVariantInput = Readonly<{
  productId: string;
  variantId: string;
  expectedVersion: number;
  sku: string;
  color: string;
  size: string;
  priceCents: number;
}>;

function normalizeText(value: string, max: number, label: string) {
  const text = value.trim();
  if (!text || text.length > max) throw new AdminAuthError("INVALID_REQUEST", `${label} is invalid.`, 400);
  return text;
}

function normalizeSku(value: string) {
  const sku = normalizeText(value, 80, "SKU");
  return sku.toUpperCase();
}

async function canChangeSku(database: Pick<VariantDatabase, "inventoryTransaction" | "purchaseReceiptLine" | "orderItem">, variantId: string) {
  const [inventoryTransactions, receiptLines, orderItems] = await Promise.all([
    database.inventoryTransaction.count({ where: { productVariantId: variantId } }),
    database.purchaseReceiptLine.count({ where: { productVariantId: variantId } }),
    database.orderItem.count({ where: { productVariantId: variantId } }),
  ]);
  return inventoryTransactions === 0 && receiptLines === 0 && orderItems === 0;
}

function toConflict(message = "This variant changed after you opened it. Reload the latest version before saving.") {
  return new AdminAuthError("STALE_VARIANT", message, 409);
}

function duplicateHandleError(message = "A variant with this SKU already exists.") {
  return new AdminAuthError("DUPLICATE_SKU", message, 409);
}

export async function createProductVariant(database: VariantDatabase, principal: AdminPrincipal, input: CreateVariantInput) {
  try {
    const productId = input.productId.trim();
    if (!productId) throw new AdminAuthError("INVALID_REQUEST", "Product ID is invalid.", 400);
    const sku = normalizeSku(input.sku);
    const color = normalizeText(input.color, 80, "Color");
    const size = normalizeText(input.size, 40, "Size");
    if (!Number.isInteger(input.priceCents) || input.priceCents < 0) throw new AdminAuthError("INVALID_REQUEST", "Price is invalid.", 400);

    const product = await database.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!product) throw new AdminAuthError("NOT_FOUND", "The product could not be found.", 404);

    const variant = await database.$transaction(async (tx) => {
      const created = await tx.productVariant.create({
        data: {
          productId,
          sku,
          color,
          size,
          priceCents: input.priceCents,
          colorHex: "",
          version: 1,
        },
        select: { id: true, productId: true, sku: true, color: true, size: true, priceCents: true, version: true },
      });
      await recordAuditEvent(tx as never, principal, {
        action: "catalog.variant_created",
        resourceType: "ProductVariant",
        resourceId: created.id,
        metadata: { productId: created.productId, variantId: created.id, sku: created.sku, color: created.color, size: created.size, priceCents: created.priceCents, version: created.version },
      });
      return created;
    });
    return Object.freeze(variant);
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw duplicateHandleError();
    throw new AdminAuthError("ADMIN_UNAVAILABLE", "The variant could not be created.", 503);
  }
}

export async function updateProductVariant(database: VariantDatabase, principal: AdminPrincipal, input: UpdateVariantInput) {
  try {
    const productId = input.productId.trim();
    const variantId = input.variantId.trim();
    if (!productId || !variantId) throw new AdminAuthError("INVALID_REQUEST", "Variant identity is invalid.", 400);
    if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) throw new AdminAuthError("INVALID_REQUEST", "Variant version is invalid.", 400);
    const sku = normalizeSku(input.sku);
    const color = normalizeText(input.color, 80, "Color");
    const size = normalizeText(input.size, 40, "Size");
    if (!Number.isInteger(input.priceCents) || input.priceCents < 0) throw new AdminAuthError("INVALID_REQUEST", "Price is invalid.", 400);

    return await database.$transaction(async (tx) => {
      const current = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: { id: true, productId: true, sku: true, version: true, color: true, size: true, priceCents: true },
      });
      if (!current || current.productId !== productId) throw new AdminAuthError("NOT_FOUND", "The variant could not be found.", 404);
      if (current.version !== input.expectedVersion) throw toConflict();

      const canEditSku = await canChangeSku(tx, variantId);
      if (!canEditSku && sku !== current.sku) throw new AdminAuthError("SKU_LOCKED", "SKU cannot be changed after operational use exists.", 400);

      const updated = await tx.productVariant.updateMany({
        where: { id: variantId, productId, version: input.expectedVersion },
        data: { sku: canEditSku ? sku : current.sku, color, size, priceCents: input.priceCents, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw toConflict();

      const next = { id: current.id, productId, sku: canEditSku ? sku : current.sku, color, size, priceCents: input.priceCents, version: input.expectedVersion + 1 };
      await recordAuditEvent(tx as never, principal, {
        action: "catalog.variant_updated",
        resourceType: "ProductVariant",
        resourceId: next.id,
        metadata: { productId: next.productId, variantId: next.id, previousVersion: current.version, newVersion: next.version, changedFields: [current.sku !== next.sku ? "sku" : null, current.color !== next.color ? "color" : null, current.size !== next.size ? "size" : null, current.priceCents !== next.priceCents ? "priceCents" : null].filter((value): value is string => value !== null).join(",") },
      });
      return Object.freeze(next);
    });
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw duplicateHandleError();
    throw new AdminAuthError("ADMIN_UNAVAILABLE", "The variant could not be updated.", 503);
  }
}
