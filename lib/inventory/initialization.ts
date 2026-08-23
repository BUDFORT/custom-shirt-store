"server-only";

import type { PrismaClient } from "../generated/prisma/client.ts";
import type { AdminPrincipal } from "../admin/auth/types.ts";
import { AdminAuthError } from "../admin/auth/errors.ts";
import { recordAuditEvent } from "../admin/audit.ts";
import { createInventoryTransaction } from "./ledger.ts";

type InventoryDatabase = PrismaClient;

export async function initializeVariantInventory(
  database: InventoryDatabase,
  principal: AdminPrincipal,
  input: Readonly<{ variantId: string; initialQuantity: number; lowStockThreshold: number; reason?: string }>,
) {
  try {
    const variantId = input.variantId.trim();
    if (!variantId) throw new AdminAuthError("INVALID_REQUEST", "Variant ID is invalid.", 400);
    if (!Number.isInteger(input.initialQuantity) || input.initialQuantity < 0 || input.initialQuantity > 100000) {
      throw new AdminAuthError("INVALID_REQUEST", "Initial quantity is invalid.", 400);
    }
    if (!Number.isInteger(input.lowStockThreshold) || input.lowStockThreshold < 0 || input.lowStockThreshold > 100000) {
      throw new AdminAuthError("INVALID_REQUEST", "Low-stock threshold is invalid.", 400);
    }
    const reason = input.reason?.trim();
    if (reason !== undefined && reason.length > 300) throw new AdminAuthError("INVALID_REQUEST", "Reason is invalid.", 400);

    return await database.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: { id: true, sku: true, productId: true, inventory: { select: { productVariantId: true } } },
      });
      if (!variant) throw new AdminAuthError("NOT_FOUND", "The variant could not be found.", 404);
      if (variant.inventory) throw new AdminAuthError("CONFLICT", "Inventory has already been initialized for this variant.", 409);

      const inventory = await tx.inventory.create({
        data: {
          productVariantId: variant.id,
          quantity: input.initialQuantity,
          lowStockThreshold: input.lowStockThreshold,
        },
        select: { productVariantId: true, quantity: true, lowStockThreshold: true },
      });
      const transaction = await createInventoryTransaction(tx, {
        productVariantId: variant.id,
        type: "INITIAL_BALANCE",
        quantityDelta: input.initialQuantity,
        balanceAfter: input.initialQuantity,
        sourceType: "SYSTEM",
        sourceId: `initialization:${variant.id}`,
        reason: reason ?? "Inventory initialized",
        actorSubject: principal.subject,
      });
      await recordAuditEvent(tx as never, principal, {
        action: "inventory.initialized",
        resourceType: "Inventory",
        resourceId: variant.id,
        metadata: {
          variantId: variant.id,
          sku: variant.sku,
          initialQuantity: input.initialQuantity,
          lowStockThreshold: input.lowStockThreshold,
        },
      });

      return Object.freeze({
        variantId: variant.id,
        sku: variant.sku,
        quantity: inventory.quantity,
        lowStockThreshold: inventory.lowStockThreshold,
        transactionId: transaction.id,
      });
    });
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    throw new AdminAuthError("ADMIN_UNAVAILABLE", "The inventory could not be initialized.", 503);
  }
}
