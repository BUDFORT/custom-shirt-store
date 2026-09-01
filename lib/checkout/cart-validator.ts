import { ProductStatus, VariantStatus } from "../generated/prisma/enums.ts";
import { permittedPrintAreaKeys, priceCommercialVariant } from "../catalog-domain/foundation.ts";
import type { ValidatedDesign } from "../designs/types.ts";
import { CheckoutError } from "./errors.ts";
import type { CheckoutRepository } from "./repository.ts";
import type {
  CheckoutCartItemDto,
  CheckoutCartItemInput,
  CheckoutCorrectionDto,
  MoneyDto,
} from "./types.ts";
import { checkedMultiply, usd } from "./pricing/money.ts";
export type CheckoutCartValidation = {
  items: CheckoutCartItemDto[];
  corrections: CheckoutCorrectionDto[];
  validatedAt: string;
};
const money = (amountCents: number): MoneyDto => usd(amountCents);
type DesignLoader = (
  ids: string[],
  owner?: string,
) => Promise<Map<string, ValidatedDesign>>;
export function createCheckoutCartValidator(
  repository: CheckoutRepository,
  loadDesigns: DesignLoader = async () => new Map(),
) {
  return {
    async validate(
      inputs: CheckoutCartItemInput[],
      context?: { ownerKeyHash?: string },
    ): Promise<CheckoutCartValidation> {
      try {
        const designIds = inputs.flatMap((item) =>
          item.designId ? [item.designId] : [],
        );
        if (designIds.length && !context?.ownerKeyHash)
          return {
            items: [],
            corrections: inputs
              .filter((item) => item.designId)
              .map((item) => ({
                variantId: item.variantId,
                designId: item.designId,
                code: "VARIANT_UNAVAILABLE",
                message: "This customized design can no longer be verified.",
              })),
            validatedAt: new Date().toISOString(),
          };
        const [records, designs] = await Promise.all([
            repository.findVariantsByIds(inputs.map((item) => item.variantId)),
            loadDesigns(designIds, context?.ownerKeyHash),
          ]),
          byId = new Map(records.map((record) => [record.id, record])),
          totals = new Map<string, number>();
        for (const input of inputs)
          totals.set(
            input.variantId,
            (totals.get(input.variantId) ?? 0) + input.quantity,
          );
        const corrections: CheckoutCorrectionDto[] = [],
          items: CheckoutCartItemDto[] = [];
        for (const input of inputs) {
          const record = byId.get(input.variantId),
            base = {
              variantId: input.variantId,
              ...(input.designId ? { designId: input.designId } : {}),
            };
          let issue: CheckoutCorrectionDto | null = null;
          if (!record)
            issue = {
              ...base,
              code: "VARIANT_UNAVAILABLE",
              message: "This variant is no longer available.",
            };
          else if (record.product.status !== ProductStatus.ACTIVE)
            issue = {
              ...base,
              code: "PRODUCT_UNAVAILABLE",
              message: "This product is no longer available.",
            };
          else if (record.status !== VariantStatus.ACTIVE)
            issue = {
              ...base,
              code: "VARIANT_UNAVAILABLE",
              message: "This variant is no longer available.",
            };
          else if (
            input.designId &&
            (!designs.has(input.designId) ||
              designs.get(input.designId)!.productId !== record.product.id ||
              designs.get(input.designId)!.productVariantId !== record.id)
          )
            issue = {
              ...base,
              code: "VARIANT_UNAVAILABLE",
              message:
                "This customized design is unavailable or does not match this product.",
            };
          const requested = totals.get(input.variantId) ?? input.quantity,
            tracked = record?.product.inventoryPolicy ?? "TRACKED";
          if (
            !issue &&
            tracked === "TRACKED" &&
            (!record!.inventory || record!.inventory.quantity <= 0)
          )
            issue = {
              ...base,
              code: "INVENTORY_UNAVAILABLE",
              message: "This item is currently out of stock.",
              maximumQuantity: 0,
            };
          else if (
            !issue &&
            tracked === "TRACKED" &&
            requested > record!.inventory!.quantity
          )
            issue = {
              ...base,
              code: "INSUFFICIENT_INVENTORY",
              message: `Only ${record!.inventory!.quantity} available across all designs for this variant.`,
              requestedQuantity: requested,
              maximumQuantity: record!.inventory!.quantity,
            };
          const design = input.designId ? designs.get(input.designId) : undefined,
            selectedPrintAreaKeys = design?.configuration.schemaVersion === 2 ? design.configuration.surfaces.map((surface) => surface.printAreaKey) : [],
            explicitPrintAreaKeys = record?.printAreas?.map((row) => row.customizationPrintArea.printAreaKey) ?? [],
            permittedPrintAreas = permittedPrintAreaKeys(explicitPrintAreaKeys.length ? explicitPrintAreaKeys : selectedPrintAreaKeys, explicitPrintAreaKeys),
            priced = record ? priceCommercialVariant({ basePriceCents: record.priceCents, selectedPrintAreaKeys, permittedPrintAreaKeys: permittedPrintAreas, charges: (record.printAreaPrices ?? []).map((row) => ({ printAreaKey: row.customizationPrintArea.printAreaKey, amountCents: row.amountCents, active: row.active })) }) : null;
          if (!issue && input.previousUnitPriceCents !== undefined && input.previousUnitPriceCents !== priced!.unitPriceCents)
            issue = {
              ...base,
              code: "PRICE_CHANGED",
              message:
                "The price changed. Accept the updated cart price before trying checkout again.",
              previousPrice: money(input.previousUnitPriceCents),
              authoritativePrice: money(priced!.unitPriceCents),
            };
          if (issue) {
            corrections.push(issue);
            continue;
          }
          items.push({
            lineId: input.lineId,
            productId: record!.product.id,
            productSlug: record!.product.slug,
            productName: record!.product.name,
            variantId: record!.id,
            ...(input.designId ? { designId: input.designId } : {}),
            sku: record!.sku,
            color: record!.color ?? "",
            size: record!.size ?? "",
            shippingClass: record!.product.shippingClass,
            taxClass: record!.product.taxClass,
            quantity: input.quantity,
            unitPrice: money(priced!.unitPriceCents),
            lineSubtotal: money(
              checkedMultiply(priced!.unitPriceCents, input.quantity),
            ),
            commercialSnapshot: { productFamily: record!.product.productFamily, productType: record!.product.productType, options: (record!.optionValues ?? []).map((value) => ({ key: value.optionDefinition.key, label: value.optionDefinition.label, valueType: value.optionDefinition.valueType, canonicalValue: value.canonicalValue, value: value.value })), permittedPrintAreaKeys: permittedPrintAreas, selectedPrintAreaKeys, basePriceCents: priced!.basePriceCents, printAreaCharges: priced!.printAreaCharges },
          });
        }
        return { items, corrections, validatedAt: new Date().toISOString() };
      } catch (error) {
        if (error instanceof CheckoutError) throw error;
        console.error("Checkout catalog validation failed.");
        throw new CheckoutError(
          "DATABASE_UNAVAILABLE",
          "Checkout inventory could not be verified. Please try again.",
          503,
        );
      }
    },
  };
}
