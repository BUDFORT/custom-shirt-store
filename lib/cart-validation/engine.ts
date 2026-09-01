import { ProductStatus, VariantStatus } from "../generated/prisma/enums.ts";
import { deriveStockStatus } from "../catalog/stock.ts";
import type { ValidatedDesign } from "../designs/types.ts";
import { CartValidationError, sanitizedError } from "./errors.ts";
import type {
  CartValidationRepository,
  ValidationVariantRecord,
} from "./repository.ts";
import type {
  RevalidateCartRequest,
  RevalidationResult,
  RevalidateCartResponse,
  ValidateAddRequest,
  ValidateAddResponse,
  ValidatedCartItemDto,
} from "./types.ts";
type DesignLoader = (
  ids: string[],
  owner?: string,
) => Promise<Map<string, ValidatedDesign>>;
function assertEnabled() {
  if (process.env.CART_SERVER_VALIDATION === "disabled")
    throw new CartValidationError(
      "VALIDATION_DISABLED",
      "Cart additions are temporarily unavailable for maintenance.",
      503,
    );
}
function legacyKey(value: {
  productSlug: string;
  color: string;
  size: string;
}) {
  return JSON.stringify([value.productSlug, value.color, value.size]);
}
function imageFor(record: NonNullable<ValidationVariantRecord>) {
  return record.images[0] ?? record.product.images[0] ?? null;
}
function authoritative(
  record: NonNullable<ValidationVariantRecord>,
  quantity: number,
  designId?: string,
): ValidatedCartItemDto {
  const image = imageFor(record),
    available = Math.max(0, record.inventory?.quantity ?? 0),
    threshold = Math.max(0, record.inventory?.lowStockThreshold ?? 0);
  return {
    productId: record.product.id,
    productSlug: record.product.slug,
    productName: record.product.name,
    categoryName: record.product.category.name,
    variantId: record.id,
    ...(designId ? { designId } : {}),
    sku: record.sku,
    color: record.color ?? "",
    colorHex: record.colorHex ?? "",
    size: record.size ?? "",
    unitPriceCents: record.priceCents,
    currency: "USD",
    quantity,
    stockStatus: deriveStockStatus(available, threshold),
    maximumQuantity: Math.min(99, available),
    visual: {
      imageUrl: image?.url ?? null,
      imageAlt: image?.altText ?? null,
      art: record.product.art,
      accent: record.product.accent,
    },
  };
}
function availability(record: ValidationVariantRecord) {
  if (!record)
    return {
      status: "VARIANT_UNAVAILABLE" as const,
      message: "This variant is no longer available.",
    };
  if (record.product.status !== ProductStatus.ACTIVE)
    return {
      status: "PRODUCT_UNAVAILABLE" as const,
      message: "This product is no longer available.",
    };
  if (record.status !== VariantStatus.ACTIVE)
    return {
      status: "VARIANT_UNAVAILABLE" as const,
      message: "This variant is no longer available.",
    };
  if (!record.inventory || record.inventory.quantity <= 0)
    return {
      status: "INVENTORY_UNAVAILABLE" as const,
      message: "This item is currently out of stock.",
    };
  return null;
}
async function designsFor(
  items: Array<{ designId?: string }>,
  owner: string | undefined,
  loader: DesignLoader,
) {
  const ids = items.flatMap((item) => (item.designId ? [item.designId] : []));
  if (!ids.length) return new Map<string, ValidatedDesign>();
  if (!owner)
    throw new CartValidationError(
      "VARIANT_UNAVAILABLE",
      "This customized design can no longer be verified.",
      409,
    );
  try {
    return await loader(ids, owner);
  } catch {
    throw new CartValidationError(
      "VALIDATION_UNAVAILABLE",
      "Custom design availability could not be verified.",
      503,
    );
  }
}
function validDesign(
  item: { designId?: string; variantId: string },
  record: NonNullable<ValidationVariantRecord>,
  designs: Map<string, ValidatedDesign>,
) {
  if (!item.designId) return true;
  const design = designs.get(item.designId);
  return Boolean(
    design &&
    design.productId === record.product.id &&
    design.productVariantId === record.id,
  );
}
export function createCartValidationService(
  repository: CartValidationRepository,
  loader: DesignLoader = async () => new Map(),
) {
  return {
    async validateAdd(
      input: ValidateAddRequest,
      context?: { ownerKeyHash?: string },
    ): Promise<ValidateAddResponse> {
      assertEnabled();
      try {
        const record = await repository.findVariantById(input.variantId),
          unavailable = availability(record);
        if (unavailable) {
          const code =
            unavailable.status === "PRODUCT_UNAVAILABLE"
              ? "PRODUCT_UNAVAILABLE"
              : unavailable.status === "VARIANT_UNAVAILABLE"
                ? "VARIANT_UNAVAILABLE"
                : "INVENTORY_UNAVAILABLE";
          throw new CartValidationError(
            code,
            unavailable.message,
            code === "INVENTORY_UNAVAILABLE" ? 409 : 404,
          );
        }
        if (
          (input.product.id && input.product.id !== record!.product.id) ||
          (input.product.slug && input.product.slug !== record!.product.slug)
        )
          throw new CartValidationError(
            "VARIANT_UNAVAILABLE",
            "That variant does not belong to the selected product.",
            404,
          );
        if (input.color !== record!.color || input.size !== record!.size)
          throw new CartValidationError(
            "SELECTION_MISMATCH",
            "The selected color or size no longer matches this variant.",
            409,
          );
        const designs = await designsFor(
          [input],
          context?.ownerKeyHash,
          loader,
        );
        if (!validDesign(input, record!, designs))
          throw new CartValidationError(
            "VARIANT_UNAVAILABLE",
            "This customized design is unavailable or does not match the selected shirt.",
            409,
          );
        const resulting =
            (input.currentVariantQuantity ?? input.currentCartQuantity) +
            input.requestedQuantity,
          maximum = Math.min(99, record!.inventory!.quantity);
        if (resulting > maximum)
          throw new CartValidationError(
            "INSUFFICIENT_INVENTORY",
            `Only ${maximum} available.`,
            409,
            maximum,
          );
        return {
          item: authoritative(
            record!,
            input.currentCartQuantity + input.requestedQuantity,
            input.designId,
          ),
        };
      } catch (error) {
        throw sanitizedError(error);
      }
    },
    async revalidate(
      input: RevalidateCartRequest,
      context?: { ownerKeyHash?: string },
    ): Promise<RevalidateCartResponse> {
      assertEnabled();
      try {
        const current = input.items.filter((item) => item.storageVersion === 2),
          legacy = input.items.filter((item) => item.storageVersion === 1);
        const [currentRecords, legacyRecords, designs] = await Promise.all([
            repository.findVariantsByIds(current.map((item) => item.variantId)),
            repository.findLegacyVariants(legacy),
            designsFor(current, context?.ownerKeyHash, loader),
          ]),
          byId = new Map(currentRecords.map((record) => [record.id, record])),
          byLegacy = new Map(
            legacyRecords.map((record) => [
              legacyKey({
                productSlug: record.product.slug,
                color: record.color ?? "",
                size: record.size ?? "",
              }),
              record,
            ]),
          ),
          totals = new Map<string, number>();
        for (const item of current)
          totals.set(
            item.variantId,
            (totals.get(item.variantId) ?? 0) + item.quantity,
          );
        const results: RevalidationResult[] = input.items.map((item) => {
          const record =
              item.storageVersion === 2
                ? (byId.get(item.variantId) ?? null)
                : (byLegacy.get(legacyKey(item)) ?? null),
            unavailable = availability(record);
          if (unavailable)
            return {
              clientItemId: item.clientItemId,
              status: unavailable.status,
              authoritativeItem: record
                ? authoritative(
                    record,
                    item.quantity,
                    item.storageVersion === 2 ? item.designId : undefined,
                  )
                : null,
              message: unavailable.message,
            };
          if (item.storageVersion === 2 && !validDesign(item, record!, designs))
            return {
              clientItemId: item.clientItemId,
              status: "VARIANT_UNAVAILABLE",
              authoritativeItem: null,
              message:
                "This customized design is unavailable or no longer belongs to this shirt.",
            };
          const fresh = authoritative(
              record!,
              item.quantity,
              item.storageVersion === 2 ? item.designId : undefined,
            ),
            requested =
              item.storageVersion === 2
                ? (totals.get(item.variantId) ?? item.quantity)
                : item.quantity;
          if (requested > fresh.maximumQuantity)
            return {
              clientItemId: item.clientItemId,
              status: "INSUFFICIENT_INVENTORY",
              authoritativeItem: fresh,
              message: `Only ${fresh.maximumQuantity} available across all designs for this variant.`,
            };
          if (
            item.storageVersion === 2 &&
            item.previousUnitPriceCents !== fresh.unitPriceCents
          )
            return {
              clientItemId: item.clientItemId,
              status: "PRICE_CHANGED",
              authoritativeItem: fresh,
              previousUnitPriceCents: item.previousUnitPriceCents,
              message: "The price changed and your subtotal was updated.",
            };
          return {
            clientItemId: item.clientItemId,
            status: "VALID",
            authoritativeItem: fresh,
          };
        });
        return { validatedAt: new Date().toISOString(), results };
      } catch (error) {
        throw sanitizedError(error);
      }
    },
  };
}
